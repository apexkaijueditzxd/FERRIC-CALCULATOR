//! # Ferric Calc — calculator core
//!
//! A dependency-free mathematical expression engine written in Rust and compiled
//! to WebAssembly (`wasm32-unknown-unknown`). Everything the web UI computes —
//! parsing, precedence, functions, formatting and error messages — happens in
//! this file. The TypeScript side only draws pixels and forwards keystrokes.
//!
//! ## ABI (plain C, no wasm-bindgen required)
//!
//! * `alloc(len) -> ptr`, `dealloc(ptr, len)` — linear-memory buffers for I/O
//! * `evaluate(in_ptr, in_len, out_ptr, out_cap, ans) -> written` — evaluate a
//!   UTF-8 expression, write UTF-8 text (a number or an error message) into
//!   `out_ptr`, return the number of bytes written
//! * `status() -> i32` — 0 = ok, 1 = syntax error, 2 = maths error, 3 = bad UTF-8
//!
//! ## Grammar
//!
//! ```text
//! expr    := term (('+' | '-') term)*
//! term    := unary (('*' | '/' | 'mod' | implicit) unary)*
//! unary   := ('-' | '+') unary | power
//! power   := postfix ('^' unary)?            // right associative
//! postfix := primary ('!' | '%')*            // factorial, percent
//! primary := number | constant | name | name '(' args ')' | '(' expr ')'
//! ```

use std::alloc::{alloc as heap_alloc, dealloc as heap_dealloc, Layout};
use std::f64::consts::{E, PI, TAU};
use std::sync::atomic::{AtomicI32, Ordering};

// ---------------------------------------------------------------------------
// Exported ABI
// ---------------------------------------------------------------------------

static STATUS: AtomicI32 = AtomicI32::new(0);

const STATUS_OK: i32 = 0;
const STATUS_SYNTAX: i32 = 1;
const STATUS_MATH: i32 = 2;
const STATUS_ENCODING: i32 = 3;

/// Reserve `len` bytes of linear memory and hand the pointer to the host.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return std::ptr::null_mut();
    }
    match Layout::from_size_align(len, 1) {
        Ok(layout) => unsafe { heap_alloc(layout) },
        Err(_) => std::ptr::null_mut(),
    }
}

/// Release a buffer previously returned by [`alloc`].
#[no_mangle]
pub extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 {
        return;
    }
    if let Ok(layout) = Layout::from_size_align(len, 1) {
        unsafe { heap_dealloc(ptr, layout) }
    }
}

/// Outcome of the most recent [`evaluate`] call.
#[no_mangle]
pub extern "C" fn status() -> i32 {
    STATUS.load(Ordering::Relaxed)
}

/// Evaluate `expr` and write the answer (or the error message) into `out`.
///
/// Returns the number of bytes written. `ans` is the value of the `ans` keyword,
/// which lets the host chain results without re-parsing anything.
#[no_mangle]
pub extern "C" fn evaluate(
    in_ptr: *const u8,
    in_len: usize,
    out_ptr: *mut u8,
    out_cap: usize,
    ans: f64,
) -> usize {
    if in_ptr.is_null() || out_ptr.is_null() || out_cap == 0 {
        return 0;
    }
    let (text, code) = unsafe {
        let raw = std::slice::from_raw_parts(in_ptr, in_len);
        match std::str::from_utf8(raw) {
            Ok(src) => compute(src, ans),
            Err(_) => ("the input was not valid UTF-8".to_string(), STATUS_ENCODING),
        }
    };
    let out = unsafe { std::slice::from_raw_parts_mut(out_ptr, out_cap) };
    let bytes = text.as_bytes();
    let n = bytes.len().min(out.len());
    out[..n].copy_from_slice(&bytes[..n]);
    STATUS.store(code, Ordering::Relaxed);
    n
}

fn compute(raw: &str, ans: f64) -> (String, i32) {
    match evaluate_expression(raw, ans) {
        Ok(value) => (format_number(value), STATUS_OK),
        Err(err) => (err.message, err.code),
    }
}

// ---------------------------------------------------------------------------
// Normalisation — the UI may send pretty symbols (× ÷ π √ ² …)
// ---------------------------------------------------------------------------

fn normalize(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 8);
    for ch in input.chars() {
        match ch {
            '×' | '·' | '✕' | '∗' => out.push('*'),
            '÷' | '∕' => out.push('/'),
            '−' | '–' | '—' | '‒' => out.push('-'),
            '＋' => out.push('+'),
            '（' => out.push('('),
            '）' => out.push(')'),
            '，' => out.push(','),
            'π' | 'Π' => out.push_str(" pi "),
            'τ' => out.push_str(" tau "),
            'φ' => out.push_str(" phi "),
            '√' => out.push_str(" sqrt "),
            '²' => out.push_str("^2"),
            '³' => out.push_str("^3"),
            '％' => out.push('%'),
            '！' => out.push('!'),
            ' ' | '\t' | '\n' | '\r' | '\u{a0}' => out.push(' '),
            other => out.push(other),
        }
    }
    out
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

struct CalcError {
    message: String,
    code: i32,
}

impl CalcError {
    fn syntax(message: impl Into<String>, position: usize) -> Self {
        CalcError {
            message: format!("{} (at character {})", message.into(), position + 1),
            code: STATUS_SYNTAX,
        }
    }

    fn maths(message: impl Into<String>) -> Self {
        CalcError {
            message: message.into(),
            code: STATUS_MATH,
        }
    }
}

type Calc<T> = Result<T, CalcError>;

// ---------------------------------------------------------------------------
// Lexer
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, PartialEq)]
enum Tok {
    Num(f64),
    Ident(String),
    Plus,
    Minus,
    Star,
    Slash,
    Caret,
    LParen,
    RParen,
    Comma,
    Bang,
    Percent,
    End,
}

struct Token {
    tok: Tok,
    pos: usize,
}

fn describe(tok: &Tok) -> String {
    match tok {
        Tok::Num(v) => format!("number {v}"),
        Tok::Ident(name) => format!("`{name}`"),
        Tok::Plus => "`+`".into(),
        Tok::Minus => "`-`".into(),
        Tok::Star => "`*`".into(),
        Tok::Slash => "`/`".into(),
        Tok::Caret => "`^`".into(),
        Tok::LParen => "`(`".into(),
        Tok::RParen => "`)`".into(),
        Tok::Comma => "`,`".into(),
        Tok::Bang => "`!`".into(),
        Tok::Percent => "`%`".into(),
        Tok::End => "the end of the expression".into(),
    }
}

fn lex(src: &str) -> Calc<Vec<Token>> {
    let chars: Vec<char> = src.chars().collect();
    let mut tokens: Vec<Token> = Vec::new();
    let mut i = 0usize;

    while i < chars.len() {
        let c = chars[i];

        if c == ' ' {
            i += 1;
            continue;
        }

        let pos = i;

        // Numbers: 12, 1.5, .5, 6.02e23
        if c.is_ascii_digit() || c == '.' {
            let start = i;
            let mut seen_dot = false;
            while i < chars.len() {
                let ch = chars[i];
                if ch.is_ascii_digit() {
                    i += 1;
                } else if ch == '.' && !seen_dot {
                    seen_dot = true;
                    i += 1;
                } else {
                    break;
                }
            }
            if i < chars.len() && (chars[i] == 'e' || chars[i] == 'E') {
                let mut j = i + 1;
                if j < chars.len() && (chars[j] == '+' || chars[j] == '-') {
                    j += 1;
                }
                if j < chars.len() && chars[j].is_ascii_digit() {
                    while j < chars.len() && chars[j].is_ascii_digit() {
                        j += 1;
                    }
                    i = j;
                }
            }
            let text: String = chars[start..i].iter().collect();
            match text.parse::<f64>() {
                Ok(value) if value.is_finite() => tokens.push(Token { tok: Tok::Num(value), pos }),
                _ => {
                    return Err(CalcError::syntax(
                        format!("`{text}` is not a number I can read"),
                        pos,
                    ))
                }
            }
            continue;
        }

        // Names: sin, pi, ans, log10 …
        if c.is_alphabetic() || c == '_' {
            let start = i;
            while i < chars.len() && (chars[i].is_alphanumeric() || chars[i] == '_') {
                i += 1;
            }
            let text: String = chars[start..i].iter().collect();
            tokens.push(Token {
                tok: Tok::Ident(text.to_lowercase()),
                pos,
            });
            continue;
        }

        let tok = match c {
            '+' => Tok::Plus,
            '-' => Tok::Minus,
            '*' => Tok::Star,
            '/' => Tok::Slash,
            '^' => Tok::Caret,
            '(' | '[' | '{' => Tok::LParen,
            ')' | ']' | '}' => Tok::RParen,
            ',' => Tok::Comma,
            '!' => Tok::Bang,
            '%' => Tok::Percent,
            other => {
                return Err(CalcError::syntax(
                    format!("unexpected character `{other}`"),
                    pos,
                ))
            }
        };
        tokens.push(Token { tok, pos });
        i += 1;
    }

    tokens.push(Token {
        tok: Tok::End,
        pos: chars.len(),
    });
    Ok(tokens)
}

// ---------------------------------------------------------------------------
// Parser + evaluator (recursive descent, single pass)
// ---------------------------------------------------------------------------

struct Parser {
    tokens: Vec<Token>,
    index: usize,
    ans: f64,
}

impl Parser {
    fn peek(&self) -> &Tok {
        &self.tokens[self.index].tok
    }

    fn pos(&self) -> usize {
        self.tokens[self.index].pos
    }

    fn bump(&mut self) -> Tok {
        let tok = self.tokens[self.index].tok.clone();
        if self.index + 1 < self.tokens.len() {
            self.index += 1;
        }
        tok
    }

    fn at(&self, wanted: &Tok) -> bool {
        self.peek() == wanted
    }

    fn expr(&mut self) -> Calc<f64> {
        let mut lhs = self.term()?;
        loop {
            match self.peek() {
                Tok::Plus => {
                    self.bump();
                    lhs += self.term()?;
                }
                Tok::Minus => {
                    self.bump();
                    lhs -= self.term()?;
                }
                _ => break,
            }
        }
        Ok(lhs)
    }

    fn term(&mut self) -> Calc<f64> {
        let mut lhs = self.unary()?;
        loop {
            match self.peek() {
                Tok::Star => {
                    self.bump();
                    lhs *= self.unary()?;
                }
                Tok::Slash => {
                    self.bump();
                    let rhs = self.unary()?;
                    if rhs == 0.0 {
                        return Err(CalcError::maths("division by zero"));
                    }
                    lhs /= rhs;
                }
                Tok::Ident(name) if name == "mod" => {
                    self.bump();
                    lhs = modulo(lhs, self.unary()?)?;
                }
                // `%` is modulo when something follows it (`5 % 3`), otherwise it is
                // a postfix percent (`50%`), which the postfix parser has consumed.
                Tok::Percent => {
                    self.bump();
                    lhs = modulo(lhs, self.unary()?)?;
                }
                // Implicit multiplication: 2(3+4), 3pi, 2sin(1), (1+2)(3+4)
                Tok::Num(_) | Tok::LParen | Tok::Ident(_) => {
                    lhs *= self.unary()?;
                }
                _ => break,
            }
        }
        Ok(lhs)
    }

    fn unary(&mut self) -> Calc<f64> {
        match self.peek() {
            Tok::Minus => {
                self.bump();
                Ok(-self.unary()?)
            }
            Tok::Plus => {
                self.bump();
                self.unary()
            }
            _ => self.power(),
        }
    }

    fn power(&mut self) -> Calc<f64> {
        let base = self.postfix()?;
        if self.at(&Tok::Caret) {
            self.bump();
            let exponent = self.unary()?; // right associative: 2^3^2 == 2^9
            let value = base.powf(exponent);
            if value.is_nan() {
                return Err(CalcError::maths(
                    "a negative number has no real power with that exponent",
                ));
            }
            return Ok(value);
        }
        Ok(base)
    }

    fn postfix(&mut self) -> Calc<f64> {
        let mut value = self.primary()?;
        loop {
            match self.peek() {
                Tok::Bang => {
                    self.bump();
                    value = factorial(value)?;
                }
                Tok::Percent if !self.operand_follows() => {
                    self.bump();
                    value /= 100.0;
                }
                _ => break,
            }
        }
        Ok(value)
    }

    /// True when the token after the current one can start a value, which turns
    /// the current `%` into a modulo operator instead of a percent sign.
    fn operand_follows(&self) -> bool {
        match self.tokens.get(self.index + 1) {
            Some(next) => matches!(next.tok, Tok::Num(_) | Tok::Ident(_) | Tok::LParen),
            None => false,
        }
    }

    fn primary(&mut self) -> Calc<f64> {
        let pos = self.pos();
        match self.bump() {
            Tok::Num(value) => Ok(value),
            Tok::LParen => {
                let value = self.expr()?;
                if self.at(&Tok::RParen) {
                    self.bump();
                    Ok(value)
                } else {
                    Err(CalcError::syntax("missing a closing `)`", self.pos()))
                }
            }
            Tok::Ident(name) => self.name(&name, pos),
            Tok::End => Err(CalcError::syntax("the expression stops too early", pos)),
            other => Err(CalcError::syntax(
                format!("unexpected {}", describe(&other)),
                pos,
            )),
        }
    }

    fn name(&mut self, name: &str, pos: usize) -> Calc<f64> {
        match name {
            "pi" => return Ok(PI),
            "tau" => return Ok(TAU),
            "e" => return Ok(E),
            "phi" => return Ok((1.0 + 5f64.sqrt()) / 2.0),
            "ans" | "answer" | "last" => return Ok(self.ans),
            "mod" => {
                return Err(CalcError::syntax(
                    "`mod` needs a number on both sides",
                    pos,
                ))
            }
            _ => {}
        }

        let (min_args, max_args) = match function_bounds(name) {
            Some(bounds) => bounds,
            None => {
                return Err(CalcError::syntax(
                    format!("I don't know a function or constant called `{name}`"),
                    pos,
                ))
            }
        };

        if !self.at(&Tok::LParen) {
            return Err(CalcError::syntax(
                format!("{name} needs parentheses, like {name}(…)"),
                pos,
            ));
        }
        self.bump();

        let mut args: Vec<f64> = Vec::new();
        if self.at(&Tok::RParen) {
            self.bump();
        } else {
            loop {
                args.push(self.expr()?);
                match self.peek() {
                    Tok::Comma => {
                        self.bump();
                    }
                    Tok::RParen => {
                        self.bump();
                        break;
                    }
                    _ => {
                        return Err(CalcError::syntax(
                            format!("missing a closing `)` after {name}(…)"),
                            self.pos(),
                        ))
                    }
                }
                if args.len() > 4 {
                    return Err(CalcError::syntax("too many arguments", pos));
                }
            }
        }

        if args.len() < min_args || args.len() > max_args {
            let wanted = if min_args == max_args {
                format!("{min_args}")
            } else {
                format!("{min_args} or {max_args}")
            };
            return Err(CalcError::syntax(
                format!("{name} takes {wanted} argument(s), got {}", args.len()),
                pos,
            ));
        }

        apply_function(name, &args, pos)
    }
}

// ---------------------------------------------------------------------------
// Functions
// ---------------------------------------------------------------------------

fn function_bounds(name: &str) -> Option<(usize, usize)> {
    Some(match name {
        "sqrt" | "cbrt" | "abs" | "sin" | "cos" | "tan" | "asin" | "acos" | "atan" | "sinh"
        | "cosh" | "tanh" | "asinh" | "acosh" | "atanh" | "ln" | "log2" | "log10" | "exp"
        | "floor" | "ceil" | "round" | "trunc" | "sign" | "fact" => (1, 1),
        "log" => (1, 2),
        "root" | "pow" | "min" | "max" | "hypot" => (2, 2),
        _ => return None,
    })
}

fn apply_function(name: &str, args: &[f64], pos: usize) -> Calc<f64> {
    let x = args[0];
    let value = match name {
        "sqrt" => {
            if x < 0.0 {
                return Err(CalcError::maths(
                    "sqrt is undefined for negative numbers",
                ));
            }
            x.sqrt()
        }
        "cbrt" => x.cbrt(),
        "abs" => x.abs(),
        "sin" => x.sin(),
        "cos" => x.cos(),
        "tan" => x.tan(),
        "asin" => {
            if !(-1.0..=1.0).contains(&x) {
                return Err(CalcError::maths(
                    "asin only accepts values between -1 and 1",
                ));
            }
            x.asin()
        }
        "acos" => {
            if !(-1.0..=1.0).contains(&x) {
                return Err(CalcError::maths(
                    "acos only accepts values between -1 and 1",
                ));
            }
            x.acos()
        }
        "atan" => x.atan(),
        "sinh" => x.sinh(),
        "cosh" => x.cosh(),
        "tanh" => x.tanh(),
        "asinh" => x.asinh(),
        "acosh" => {
            if x < 1.0 {
                return Err(CalcError::maths("acosh needs a value of at least 1"));
            }
            x.acosh()
        }
        "atanh" => {
            if !(-1.0..1.0).contains(&x) {
                return Err(CalcError::maths(
                    "atanh only accepts values between -1 and 1",
                ));
            }
            x.atanh()
        }
        "ln" => {
            if x <= 0.0 {
                return Err(CalcError::maths("ln is undefined for values of 0 or less"));
            }
            x.ln()
        }
        "log10" => {
            if x <= 0.0 {
                return Err(CalcError::maths("log is undefined for values of 0 or less"));
            }
            x.log10()
        }
        "log2" => {
            if x <= 0.0 {
                return Err(CalcError::maths("log2 is undefined for values of 0 or less"));
            }
            x.log2()
        }
        "log" => {
            if args.len() == 2 {
                let base = args[1];
                if x <= 0.0 || base <= 0.0 || base == 1.0 {
                    return Err(CalcError::maths(
                        "log needs a positive value and a base above 0 that isn't 1",
                    ));
                }
                x.log(base)
            } else {
                if x <= 0.0 {
                    return Err(CalcError::maths("log is undefined for values of 0 or less"));
                }
                x.log10()
            }
        }
        "exp" => x.exp(),
        "floor" => x.floor(),
        "ceil" => x.ceil(),
        "round" => x.round(),
        "trunc" => x.trunc(),
        "sign" => {
            if x > 0.0 {
                1.0
            } else if x < 0.0 {
                -1.0
            } else {
                0.0
            }
        }
        "fact" => factorial(x)?,
        "root" => {
            let n = args[1];
            if n == 0.0 {
                return Err(CalcError::maths("a zeroth root does not exist"));
            }
            if x < 0.0 {
                if n.fract() == 0.0 && (n as i64) % 2 != 0 {
                    -(-x).powf(1.0 / n)
                } else {
                    return Err(CalcError::maths(
                        "an even root of a negative number is not real",
                    ));
                }
            } else {
                x.powf(1.0 / n)
            }
        }
        "pow" => {
            let value = x.powf(args[1]);
            if value.is_nan() {
                return Err(CalcError::maths(
                    "a negative number has no real power with that exponent",
                ));
            }
            value
        }
        "min" => x.min(args[1]),
        "max" => x.max(args[1]),
        "hypot" => x.hypot(args[1]),
        unknown => {
            return Err(CalcError::syntax(
                format!("I don't know a function called `{unknown}`"),
                pos,
            ))
        }
    };

    if value.is_nan() {
        return Err(CalcError::maths(format!(
            "{name} is undefined for that value"
        )));
    }
    if value.is_infinite() {
        return Err(CalcError::maths(format!(
            "{name} overflowed the 64-bit float range"
        )));
    }
    Ok(value)
}

fn modulo(lhs: f64, rhs: f64) -> Calc<f64> {
    if rhs == 0.0 {
        return Err(CalcError::maths("modulo by zero"));
    }
    Ok(lhs % rhs)
}

fn factorial(x: f64) -> Calc<f64> {
    if x < 0.0 || x.fract() != 0.0 {
        return Err(CalcError::maths("factorial only works on whole numbers ≥ 0"));
    }
    if x > 170.0 {
        return Err(CalcError::maths(
            "factorial is too big for a 64-bit float (max is 170!)",
        ));
    }
    let n = x as u64;
    let mut acc = 1.0_f64;
    for k in 2..=n {
        acc *= k as f64;
    }
    Ok(acc)
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

fn evaluate_expression(raw: &str, ans: f64) -> Calc<f64> {
    if raw.trim().is_empty() {
        return Err(CalcError::syntax("there is nothing to calculate", 0));
    }
    let source = normalize(raw);
    let tokens = lex(&source)?;
    let mut parser = Parser {
        tokens,
        index: 0,
        ans,
    };
    let value = parser.expr()?;

    match parser.peek() {
        Tok::End => {}
        Tok::RParen => {
            return Err(CalcError::syntax(
                "there is one `)` too many",
                parser.pos(),
            ))
        }
        other => {
            return Err(CalcError::syntax(
                format!("unexpected {}", describe(other)),
                parser.pos(),
            ))
        }
    }

    if value.is_nan() {
        return Err(CalcError::maths("that expression has no real answer"));
    }
    if value.is_infinite() {
        return Err(CalcError::maths("the result is outside the 64-bit float range"));
    }
    if value == 0.0 {
        return Ok(0.0); // collapse -0.0
    }
    Ok(value)
}

// ---------------------------------------------------------------------------
// Number formatting — 14 significant digits, then cleaned up
// ---------------------------------------------------------------------------

fn trim_decimal(text: &str) -> String {
    if !text.contains('.') {
        return text.to_string();
    }
    let without_zeros = text.trim_end_matches('0');
    without_zeros.trim_end_matches('.').to_string()
}

fn format_number(value: f64) -> String {
    let x = if value == 0.0 { 0.0 } else { value };
    if x == 0.0 {
        return "0".to_string();
    }
    let magnitude = x.abs();

    // Huge or tiny magnitudes go to scientific notation with 13 significant digits.
    if magnitude >= 1e15 || magnitude < 1e-9 {
        let scientific = format!("{x:.12e}");
        return match scientific.split_once('e') {
            Some((mantissa, exponent)) => {
                let mantissa = trim_decimal(mantissa);
                if exponent.starts_with('-') {
                    format!("{mantissa}e{exponent}")
                } else {
                    format!("{mantissa}e+{exponent}")
                }
            }
            None => scientific,
        };
    }

    // Everything else gets 14 significant digits, which is just enough to hide
    // binary-floating-point noise (0.1 + 0.2 prints as 0.3) without lying.
    let order = magnitude.log10().floor() as i32;
    let precision = (13 - order).clamp(0, 24) as usize;
    trim_decimal(&format!("{x:.precision$}"))
}

// ---------------------------------------------------------------------------
// Unit tests — `cargo test` on the host target
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    fn ok(expr: &str) -> String {
        compute(expr, 0.0).0
    }

    #[test]
    fn arithmetic_and_precedence() {
        assert_eq!(ok("1+2*3"), "7");
        assert_eq!(ok("(1+2)*3"), "9");
        assert_eq!(ok("2^3^2"), "512");
        assert_eq!(ok("-2^2"), "-4");
        assert_eq!(ok("2(3+4)"), "14");
        assert_eq!(ok("10 mod 3"), "1");
        assert_eq!(ok("5 % 3"), "2");
        assert_eq!(ok("50%"), "0.5");
        assert_eq!(ok("200 + 10%"), "200.1");
        assert_eq!(ok("100!"), "9.332621544394e+157");
        assert_eq!(ok("5!"), "120");
        assert_eq!(ok("2pi"), "6.2831853071796");
    }

    #[test]
    fn float_noise_is_hidden() {
        assert_eq!(ok("0.1+0.2"), "0.3");
        assert_eq!(ok("1/3"), "0.33333333333333");
        assert_eq!(ok("1.007e3"), "1007");
    }

    #[test]
    fn functions_and_symbols() {
        assert_eq!(ok("sqrt(9)"), "3");
        assert_eq!(ok("√(16)"), "4");
        assert_eq!(ok("log(100)"), "2");
        assert_eq!(ok("log(8, 2)"), "3");
        assert_eq!(ok("root(-8, 3)"), "-2");
        assert_eq!(ok("max(2, 7) + min(2, 7)"), "9");
    }

    #[test]
    fn errors_are_explained() {
        assert!(compute("1/0", 0.0).0.contains("division by zero"));
        assert!(compute("2+", 0.0).0.contains("stops too early"));
        assert!(compute("(2+3", 0.0).0.contains("closing"));
        assert!(compute("sqrt(-1)", 0.0).0.contains("negative"));
        assert!(compute("2.5!", 0.0).0.contains("whole"));
        assert!(compute("foo(1)", 0.0).0.contains("don't know"));
    }

    #[test]
    fn ans_chaining() {
        let first = compute("6*7", 0.0);
        assert_eq!(first.0, "42");
        let second = compute("ans/2", 42.0);
        assert_eq!(second.0, "21");
    }

    #[test]
    fn scientific_notation() {
        assert_eq!(ok("1e20"), "1e+20");
        assert_eq!(ok("2^-40"), "9.094947017729e-13");
        assert_eq!(ok("10^15"), "1e+15");
    }
}
