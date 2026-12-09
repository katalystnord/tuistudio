//! The TUIStudio kit: how each component draws its content from its data.
//!
//! This one module is both the core's renderer for component content (the
//! renderer reads a design's props, builds the data below and calls these
//! functions) and the code a Ratatui program gets from `tuistudio generate`
//! (the generator copies the parts a design uses, with `ratatui_core::` read
//! as `ratatui::`). So the editor's canvas and the generated program draw
//! with the same code. Keep it self-contained: only `std`, Ratatui's buffer,
//! layout and style types and `unicode-width` (which Ratatui already uses).
//!
//! Positions are design cells: (0, 0) is the top-left of the design, which a
//! program puts at the top-left of the area it draws into. `Area` may reach
//! past the design's edges; what falls outside the area drawn into is left
//! out.
//!
//! The source is cut into parts by `// @part name: needs` lines, so a
//! generated module carries only what its design uses. Every part needs
//! `base`.

// @part base:
use ratatui_core::buffer::Buffer;
use ratatui_core::layout::Rect;
use ratatui_core::style::{Color, Modifier, Style};
use unicode_width::{UnicodeWidthChar, UnicodeWidthStr};

/// A box in design cells; it may be empty or reach past the design's edges.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Area {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

impl Area {
    pub const fn new(x: i32, y: i32, w: i32, h: i32) -> Self {
        Area { x, y, w, h }
    }
}

/// A line of text in styled runs.
pub type Line = Vec<(String, Style)>;

/// Where content goes along one axis of its box.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Align {
    #[default]
    Start,
    Center,
    End,
}

/// The space before content of some size in `free` spare cells.
pub fn offset(align: Align, free: i32) -> i32 {
    match align {
        Align::Start => 0,
        Align::Center => free.max(0) / 2,
        Align::End => free.max(0),
    }
}

/// The width of `s` in terminal cells.
pub fn width(s: &str) -> i32 {
    s.width() as i32
}

pub fn line_width(line: &Line) -> i32 {
    line.iter().map(|(t, _)| width(t)).sum()
}

/// A component's content: lines placed as one block in the component's
/// box (`h`, `v`), each line inside the block by `line`.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Lines {
    pub lines: Vec<Line>,
    pub h: Align,
    pub v: Align,
    pub line: Align,
    /// What a program can pick in it (a list's items, a menu's entries, the
    /// tabs), in order: entry `k` is the `k`th item.
    pub entries: Vec<Entry>,
}

/// Where one entry is: `rows` lines from line `first`, columns `from` up to
/// `to` counted from where its first line starts.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Entry {
    pub first: usize,
    pub rows: usize,
    pub from: i32,
    pub to: i32,
}

impl Entry {
    /// The whole width of the box on line `line`.
    pub fn row(line: usize) -> Self {
        Entry { first: line, rows: 1, from: i32::MIN / 2, to: i32::MAX / 2 }
    }
}

impl Lines {
    pub fn new(lines: Vec<Line>, h: Align, v: Align, line: Align) -> Self {
        Lines { lines, h, v, line, entries: Vec::new() }
    }

    /// Where the block goes in `at`: its left and top cells, its width and
    /// height, and the width of each line.
    fn place(&self, at: Area) -> (i32, i32, i32, i32, Vec<i32>) {
        let widths: Vec<i32> = self.lines.iter().map(line_width).collect();
        let block_w = widths.iter().copied().max().unwrap_or(0).min(at.w);
        let block_h = (self.lines.len() as i32).min(at.h);
        let bx = at.x + offset(self.h, at.w - block_w);
        let by = at.y + offset(self.v, at.h - block_h);
        (bx, by, block_w, block_h, widths)
    }

    /// The entry at design cell (`x`, `y`) when drawn into `at`, if any.
    pub fn entry_at(&self, at: Area, x: i32, y: i32) -> Option<usize> {
        if x < at.x || x >= at.x + at.w || y < at.y || y >= at.y + at.h {
            return None;
        }
        let (bx, by, block_w, block_h, widths) = self.place(at);
        self.entries.iter().position(|e| {
            let line = e.first as i32;
            let on_row = y >= by + line && y < by + line + e.rows as i32 && y < by + block_h;
            let start = bx + offset(self.line, block_w - widths.get(e.first).copied().unwrap_or(0));
            on_row && x >= start + e.from && x < start + e.to
        })
    }

    /// Draw into `at` (design cells) of the design drawn at `area` of `buf`,
    /// clipped to `at` and to `area`.
    pub fn draw(&self, buf: &mut Buffer, area: Rect, at: Area) {
        if at.w <= 0 || at.h <= 0 {
            return;
        }
        let (bx, by, block_w, block_h, widths) = self.place(at);
        for (i, line) in self.lines.iter().take(block_h as usize).enumerate() {
            let mut x = bx + offset(self.line, block_w - widths[i]);
            for (text, style) in line {
                x = put(buf, area, x, by + i as i32, text, *style, at);
            }
        }
    }
}

/// Write `text` at design cell (x, y), clipped to `clip` and to the design
/// drawn at `area` of `buf`; returns the cell after it. A wide character
/// that does not fit whole is left out. A zero-width character (a combining
/// mark, a variation selector, a joiner) joins the cell before it, as in a
/// terminal; control characters are dropped.
pub fn put(buf: &mut Buffer, area: Rect, x: i32, y: i32, text: &str, style: Style, clip: Area) -> i32 {
    let (left, top) = (clip.x.max(0), clip.y.max(0));
    let right = (clip.x + clip.w).min(area.width as i32);
    let bottom = (clip.y + clip.h).min(area.height as i32);
    let cell = |x: i32, y: i32| (area.x + x as u16, area.y + y as u16);
    let mut cx = x;
    // The cell written last, if the character before was drawn.
    let mut last: Option<(u16, u16)> = None;
    for ch in text.chars() {
        let Some(w) = ch.width() else { continue };
        let w = w as i32;
        if w == 0 {
            if let Some(at) = last {
                let joined = format!("{}{ch}", buf[at].symbol());
                buf[at].set_symbol(&joined);
            }
            continue;
        }
        last = None;
        if y >= top && y < bottom && cx >= left && cx + w <= right {
            let mut s = [0u8; 4];
            buf[cell(cx, y)].set_symbol(ch.encode_utf8(&mut s)).set_style(style);
            for k in 1..w {
                buf[cell(cx + k, y)].reset();
                buf[cell(cx + k, y)].set_style(style);
            }
            last = Some(cell(cx, y));
        }
        cx += w;
    }
    cx
}

/// `s` with the foreground colour `c`, if there is one.
pub fn with_fg(s: Style, c: Option<Color>) -> Style {
    match c {
        Some(c) => s.fg(c),
        None => s,
    }
}

/// The first characters of `s` that fit in `w` cells.
pub fn take_width(s: &str, w: usize) -> String {
    let mut out = String::new();
    let mut used = 0;
    for ch in s.chars() {
        let cw = ch.width().unwrap_or(0);
        if used + cw > w {
            break;
        }
        used += cw;
        out.push(ch);
    }
    out
}

/// `s` padded with spaces to `w` cells.
pub fn pad_to(s: &str, w: usize) -> String {
    let used = width(s).max(0) as usize;
    format!("{s}{}", " ".repeat(w.saturating_sub(used)))
}

/// A number as JavaScript's `String(n)` writes it, for the common cases.
pub fn number(n: f64) -> String {
    if n.fract() == 0.0 && n.abs() < 1e15 { format!("{}", n as i64) } else { format!("{n}") }
}

// @part text:
/// Word wrap to `width` columns, keeping explicit newlines; words longer than
/// a line are broken.
pub fn wrap(text: &str, columns: usize) -> Vec<String> {
    let mut out = Vec::new();
    for para in text.split('\n') {
        // `placed`: a word is on the line, even an empty one, so the spaces a
        // paragraph starts with are kept (split(' ') makes them empty words).
        let mut line = String::new();
        let mut used = 0;
        let mut placed = false;
        for word in para.split(' ') {
            let ww = width(word) as usize;
            let need = if placed { used + 1 + ww } else { ww };
            if need <= columns {
                if placed {
                    line.push(' ');
                }
                line.push_str(word);
                used = need;
                placed = true;
                continue;
            }
            if placed {
                out.push(std::mem::take(&mut line));
            }
            let mut rest = word.to_string();
            while width(&rest) as usize > columns {
                let head = take_width(&rest, columns.max(1));
                rest = rest[head.len()..].to_string();
                out.push(head);
            }
            used = width(&rest) as usize;
            placed = !rest.is_empty();
            line = rest;
        }
        out.push(line);
    }
    out
}

/// A Text's content wrapped to the box's width (`width`), aligned.
pub fn text(content: &str, width: i32, align: Align, style: Style) -> Lines {
    let content = if content.is_empty() { "Text" } else { content };
    let lines = wrap(content, width.max(1) as usize).into_iter().map(|l| vec![(l, style)]).collect();
    Lines::new(lines, align, Align::Center, align)
}

// @part button:
/// A Button's label and icons.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Button {
    pub label: String,
    pub icon_left: String,
    pub icon_right: String,
    /// Shown after the left icon when the icon is set apart (`separated`).
    pub number: Option<String>,
    /// The left icon set apart from the label by a bar.
    pub separated: bool,
    pub disabled: bool,
}

/// A Button's label, centred in the box inside its border.
pub fn button(b: &Button, style: Style) -> Lines {
    let label = if b.label.is_empty() { "Button" } else { &b.label };
    let right = if b.icon_right.is_empty() { String::new() } else { format!(" {}", b.icon_right) };
    let shown = if b.separated && !b.icon_left.is_empty() {
        let left = match &b.number {
            Some(n) => format!("{} {n}", b.icon_left),
            None => b.icon_left.clone(),
        };
        format!("{left} │ {label}{right}")
    } else {
        let left = if b.icon_left.is_empty() { String::new() } else { format!("{} ", b.icon_left) };
        format!("{left}{label}{right}")
    };
    // Disabled is dim and never bold: terminals disagree on showing both
    // (ECMA-48 makes them one setting, the last one wins).
    let style = if b.disabled {
        style.remove_modifier(Modifier::BOLD).add_modifier(Modifier::DIM)
    } else {
        style.add_modifier(Modifier::BOLD)
    };
    Lines::new(vec![vec![(shown, style)]], Align::Center, Align::Center, Align::Center)
}

// @part input:
/// A TextInput's text, or its placeholder while it is empty.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Input {
    pub value: String,
    pub placeholder: String,
}

pub fn input(i: &Input, style: Style) -> Lines {
    let (shown, inner) = if !i.value.is_empty() {
        (i.value.as_str(), style)
    } else if !i.placeholder.is_empty() {
        (i.placeholder.as_str(), style.add_modifier(Modifier::DIM))
    } else {
        ("___________", style.add_modifier(Modifier::DIM))
    };
    let line = vec![("[".into(), style), (shown.to_string(), inner), ("]".into(), style)];
    Lines::new(vec![line], Align::Center, Align::Center, Align::Start)
}

// @part select:
/// A Select's options and the chosen one (empty: the first).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Select {
    pub options: Vec<String>,
    pub value: String,
}

pub fn select(s: &Select, style: Style, muted: Style) -> Lines {
    let shown = if !s.value.is_empty() {
        s.value.clone()
    } else {
        s.options.first().cloned().unwrap_or_else(|| "Select".into())
    };
    Lines::new(vec![vec![(shown, style), (" ▼".into(), muted)]], Align::Center, Align::Center, Align::Start)
}

// @part progress:
/// A ProgressBar's value out of `max`.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Progress {
    pub value: f64,
    pub max: f64,
}

/// The bar and the numbers; the bar is at most 20 cells, shorter in a
/// narrow box (`width`) so the numbers still fit.
pub fn progress(p: &Progress, columns: i32, style: Style) -> Lines {
    let max = if p.max == 0.0 { 100.0 } else { p.max };
    let numbers = format!(" {}/{}", number(p.value), number(max));
    let bar = (columns - 2 - width(&numbers)).clamp(1, 20) as usize;
    let filled = ((p.value / max) * bar as f64).floor().clamp(0.0, bar as f64) as usize;
    let line = format!("[{}{}]{numbers}", "█".repeat(filled), "░".repeat(bar - filled));
    Lines::new(vec![vec![(line, style)]], Align::Center, Align::Center, Align::Start)
}

// @part check:
/// A Checkbox's or Radio's state and label.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Check {
    pub checked: bool,
    pub label: String,
}

/// How a Checkbox or Radio looks: the design's icons and colours.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct CheckLook {
    pub on: String,
    pub off: String,
    /// The brackets around the icon, if shown.
    pub brackets: Option<(String, String)>,
    pub on_color: Option<Color>,
    pub off_color: Option<Color>,
    pub label_color: Option<Color>,
}

pub fn check(c: &Check, look: &CheckLook, style: Style) -> Lines {
    let icon = if c.checked { &look.on } else { &look.off };
    let icon = match &look.brackets {
        Some((l, r)) => format!("{l}{icon}{r}"),
        None => icon.to_string(),
    };
    let color = if c.checked { look.on_color } else { look.off_color };
    let line =
        vec![(icon, with_fg(style, color)), (format!(" {}", c.label), with_fg(style, look.label_color))];
    Lines::new(vec![line], Align::Start, Align::Center, Align::Start)
}

// @part toggle:
/// A Toggle's state and label.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Toggle {
    pub on: bool,
    pub label: String,
}

/// `on_color` colours the knob while it is on.
pub fn toggle(t: &Toggle, style: Style, on_color: Option<Color>) -> Lines {
    let label = if t.label.is_empty() { "Toggle" } else { &t.label };
    let (knob, color) = if t.on { ("[ ●]", on_color) } else { ("[● ]", None) };
    let line = vec![(knob.into(), with_fg(style, color)), (format!(" {label}"), style)];
    Lines::new(vec![line], Align::Start, Align::Center, Align::Start)
}

// @part table:
/// A Table's column headings and rows of cells.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Table {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

/// The heading, a rule and the rows. The columns share the table's whole
/// width (`outer_width`, border and padding included) evenly; a cell too
/// long for its column ends in an ellipsis.
pub fn table(t: &Table, outer_width: i32, style: Style, muted: Style) -> Lines {
    let k = t.columns.len().max(1) as i32;
    let col_w = ((outer_width - (k + 1)).max(k) / k).max(3) as usize;
    let fit = |s: &str| {
        if width(s) as usize > col_w { format!("{}…", take_width(s, col_w - 1)) } else { pad_to(s, col_w) }
    };
    let mut lines: Vec<Line> = vec![
        vec![(t.columns.iter().map(|c| fit(c)).collect::<Vec<_>>().join(" "), muted)],
        vec![(t.columns.iter().map(|_| "─".repeat(col_w)).collect::<Vec<_>>().join("┼"), muted)],
    ];
    for row in &t.rows {
        let cells: Vec<String> =
            (0..t.columns.len()).map(|i| fit(row.get(i).map(String::as_str).unwrap_or(""))).collect();
        lines.push(vec![(cells.join(" "), style)]);
    }
    Lines::new(lines, Align::Center, Align::Center, Align::Start)
}

// @part tabs:
/// One tab: `icon label ● hotkey`.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Tab {
    pub label: String,
    pub icon: String,
    /// A dot after the label, for a tab that wants attention.
    pub status: bool,
    pub hotkey: String,
}

impl Tab {
    pub fn text(&self) -> String {
        let label = if self.label.is_empty() { "Tab" } else { &self.label };
        let icon = if self.icon.is_empty() { String::new() } else { format!("{} ", self.icon) };
        let status = if self.status { " ●" } else { "" };
        let hotkey = if self.hotkey.is_empty() { String::new() } else { format!(" {}", self.hotkey) };
        format!("{icon}{label}{status}{hotkey}")
    }
}

/// A row of tabs and which one is active.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Tabs {
    pub tabs: Vec<Tab>,
    pub active: usize,
}

/// Three rows of tab outlines across the box (`width`); the active tab is
/// open at the bottom. `justify` places the row; at the start the baseline
/// runs on to the right edge.
pub fn tabs(t: &Tabs, columns: i32, justify: Align, style: Style) -> Lines {
    let (mut top, mut mid, mut bot) = (String::new(), String::new(), String::new());
    let mut spans = Vec::new();
    for (i, tab) in t.tabs.iter().enumerate() {
        let text = tab.text();
        let inner = width(&text) as usize + 2;
        let start = width(&top);
        spans.push((start, start + inner as i32 + 2));
        top += &format!("╭{}╮", "─".repeat(inner));
        mid += &format!("│ {text} │");
        bot += &if i == t.active {
            format!("╯{}╰", " ".repeat(inner))
        } else {
            format!("┴{}┴", "─".repeat(inner))
        };
    }
    let free = (columns - width(&top)).max(0);
    let lead = offset(justify, free);
    let trail = free - lead;
    let row =
        |s: &str, fill: &str| format!("{}{s}{}", fill.repeat(lead as usize), fill.repeat(trail as usize));
    let bottom = row(&bot, "─");
    let lines = [row(&top, " "), row(&mid, " "), bottom].into_iter().map(|l| vec![(l, style)]).collect();
    let mut out = Lines::new(lines, Align::Start, Align::Start, Align::Start);
    out.entries = spans
        .into_iter()
        .map(|(from, to)| Entry { first: 0, rows: 3, from: lead + from, to: lead + to })
        .collect();
    out
}

// @part menu:
/// One menu entry, with its own colours when the design gives them.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct MenuItem {
    pub label: String,
    pub icon: String,
    pub hotkey: String,
    /// A rule after the entry.
    pub separator: bool,
    pub text_color: Option<Color>,
    pub selected_text_color: Option<Color>,
    pub fill_color: Option<Color>,
    pub selected_fill_color: Option<Color>,
    pub fill_text_color: Option<Color>,
    pub selected_fill_text_color: Option<Color>,
}

/// A Menu's entries and which one is selected.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Menu {
    pub items: Vec<MenuItem>,
    pub selected: usize,
}

/// How a menu is drawn.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum MenuStyle {
    #[default]
    Plain,
    /// Each entry on a coloured background (in a row).
    Filled,
    /// Each entry in a rounded outline (in a row).
    Line,
}

/// How a Menu looks: the design's choices.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct MenuLook {
    /// Entries in a row rather than a column.
    pub row: bool,
    pub style: MenuStyle,
    /// Cells between entries in a row.
    pub gap: usize,
    /// Where a row goes across and down the box.
    pub justify: Align,
    pub align: Align,
}

/// A column of entries, the selected one marked (`▶`) and bold, hotkeys at
/// the right edge of the box (`width`); or a row of entries.
pub fn menu(m: &Menu, look: &MenuLook, columns: i32, style: Style, muted: Style) -> Lines {
    let color =
        |sel: bool, normal: Option<Color>, selected: Option<Color>| if sel { selected } else { normal };
    if look.row {
        let gap = " ".repeat(look.gap);
        let tall = look.style == MenuStyle::Line;
        let mut rows: Vec<Line> = vec![Vec::new(); if tall { 3 } else { 1 }];
        let mut entries = Vec::new();
        for (i, item) in m.items.iter().enumerate() {
            let sel = i == m.selected;
            let start = line_width(&rows[0]);
            let icon = if item.icon.is_empty() { String::new() } else { format!("{} ", item.icon) };
            let body = format!(
                "{icon}{}{}",
                item.label,
                if item.hotkey.is_empty() { String::new() } else { format!(" {}", item.hotkey) }
            );
            let text_color = color(sel, item.text_color, item.selected_text_color);
            match look.style {
                MenuStyle::Filled => {
                    let bg = color(sel, item.fill_color, item.selected_fill_color)
                        .unwrap_or(Color::Rgb(255, 255, 255));
                    let fg = color(sel, item.fill_text_color, item.selected_fill_text_color)
                        .unwrap_or(Color::Rgb(0, 0, 0));
                    rows[0].push((format!(" {body} "), style.fg(fg).bg(bg)));
                }
                MenuStyle::Line => {
                    let st = with_fg(style, text_color);
                    let w = width(&body) as usize;
                    rows[0].push((format!("╭{}╮", "─".repeat(w + 2)), st));
                    rows[1].push((format!("│ {body} │"), st));
                    rows[2].push((format!("╰{}╯", "─".repeat(w + 2)), st));
                }
                MenuStyle::Plain => {
                    rows[0].push((format!("{icon}{}", item.label), with_fg(style, text_color)));
                    if !item.hotkey.is_empty() {
                        rows[0].push((format!(" {}", item.hotkey), muted));
                    }
                }
            }
            entries.push(Entry { first: 0, rows: rows.len(), from: start, to: line_width(&rows[0]) });
            if i + 1 < m.items.len() {
                let rule_row = if tall { 1 } else { 0 };
                let between = if item.separator { format!("{gap}│{gap}") } else { gap.clone() };
                let blank = " ".repeat(width(&between) as usize);
                for (r, row) in rows.iter_mut().enumerate() {
                    if item.separator && r == rule_row {
                        row.push((between.clone(), muted));
                    } else {
                        row.push((blank.clone(), style));
                    }
                }
            }
        }
        let v = if tall { Align::Start } else { look.align };
        let mut out = Lines::new(rows, look.justify, v, Align::Start);
        out.entries = entries;
        return out;
    }

    let mut lines: Vec<Line> = Vec::new();
    let mut entries = Vec::new();
    let w = columns.max(0) as usize;
    for (i, item) in m.items.iter().enumerate() {
        entries.push(Entry::row(lines.len()));
        let sel = i == m.selected;
        let mut st = with_fg(style, color(sel, item.text_color, item.selected_text_color));
        if sel {
            st = st.add_modifier(Modifier::BOLD);
        }
        let left = format!(
            "{}{}{}",
            if sel { "▶ " } else { "  " },
            if item.icon.is_empty() { String::new() } else { format!("{} ", item.icon) },
            item.label
        );
        let mut line: Line = vec![(left.clone(), st)];
        if !item.hotkey.is_empty() {
            let room = w as i32 - width(&left) - width(&item.hotkey);
            line.push((" ".repeat(room.max(1) as usize), st));
            line.push((item.hotkey.clone(), muted));
        }
        lines.push(line);
        if item.separator && i + 1 < m.items.len() {
            lines.push(vec![("─".repeat(w), muted)]);
        }
    }
    let mut out = Lines::new(lines, Align::Start, Align::Center, Align::Start);
    out.entries = entries;
    out
}

// @part list:
/// One list entry.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct ListItem {
    pub label: String,
    pub icon: String,
    pub hotkey: String,
}

/// A List's entries and which one is selected (shown reversed).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct List {
    pub items: Vec<ListItem>,
    pub selected: usize,
}

/// The entries as a block, placed across (`h`) and down (`v`) the box.
pub fn list(l: &List, h: Align, v: Align, style: Style, muted: Style) -> Lines {
    let lines = l
        .items
        .iter()
        .enumerate()
        .map(|(i, item)| {
            let st = if i == l.selected { style.add_modifier(Modifier::REVERSED) } else { style };
            let icon = if item.icon.is_empty() { String::new() } else { format!("{} ", item.icon) };
            let mut line = vec![(format!("{icon}{}", item.label), st)];
            if !item.hotkey.is_empty() {
                line.push((format!(" {}", item.hotkey), muted));
            }
            line
        })
        .collect();
    let mut out = Lines::new(lines, h, v, h);
    out.entries = (0..l.items.len()).map(Entry::row).collect();
    out
}

// @part breadcrumb:
/// One step of a Breadcrumb.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Crumb {
    pub label: String,
    pub icon: String,
}

/// A Breadcrumb's steps and what goes between them.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Breadcrumb {
    pub items: Vec<Crumb>,
    pub separator: String,
}

/// The steps in a line; when they do not fit the box (`width`), the middle
/// ones become `…`.
pub fn breadcrumb(b: &Breadcrumb, columns: i32, style: Style, muted: Style) -> Lines {
    let sep = if b.separator.is_empty() { "/" } else { &b.separator };
    let part =
        |c: &Crumb| if c.icon.is_empty() { c.label.clone() } else { format!("{} {}", c.icon, c.label) };
    let full: Vec<String> = b.items.iter().map(part).collect();
    let too_long = width(&full.join(sep)) > columns;
    let mut line: Line = Vec::new();
    for (k, c) in b.items.iter().enumerate() {
        let last = k + 1 == b.items.len();
        let shown = if too_long && !last && k > 0 { "…".to_string() } else { part(c) };
        line.push((shown, style));
        if !last {
            line.push((sep.to_string(), muted));
        }
    }
    Lines::new(vec![line], Align::Start, Align::Start, Align::Start)
}

// @part tree:
/// One node of a Tree and the nodes under it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct TreeItem {
    pub label: String,
    pub children: Vec<TreeItem>,
}

/// A Tree's top-level nodes.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Tree {
    pub items: Vec<TreeItem>,
}

/// Every node on its own row, with guide lines, from the top left.
pub fn tree(t: &Tree, style: Style) -> Lines {
    fn rows(item: &TreeItem, prefix: &str, last: bool, out: &mut Vec<String>) {
        out.push(format!("{prefix}{} {}", if last { "╰╼" } else { "├╼" }, item.label));
        let child_prefix = format!("{prefix}{}", if last { "   " } else { "│  " });
        for (i, c) in item.children.iter().enumerate() {
            rows(c, &child_prefix, i + 1 == item.children.len(), out);
        }
    }
    let mut out = vec!["┬".to_string()];
    for (i, it) in t.items.iter().enumerate() {
        rows(it, "", i + 1 == t.items.len(), &mut out);
    }
    Lines::new(
        out.into_iter().map(|r| vec![(r, style)]).collect(),
        Align::Start,
        Align::Start,
        Align::Start,
    )
}
