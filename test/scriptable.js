// A browser stand-in for the parts of Scriptable the widget uses, to look at every size without an iPhone
const wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  px = (n) => n + 'px';
class Color {
  constructor(h, a = 1) {
    this.css =
      h +
      Math.round(a * 255)
        .toString(16)
        .padStart(2, '0');
  }
  static white() {
    return new Color('#ffffff');
  }
}
class Point {
  constructor(x, y) {
    if (![x, y].every(Number.isFinite)) throw new Error('bad point');
    Object.assign(this, { x, y });
  }
}
class Size {
  constructor(width, height) {
    Object.assign(this, { width, height });
  }
}
class Rect {
  constructor(x, y, w, h) {
    if (![x, y, w, h].every(Number.isFinite)) throw new Error('bad rect');
    Object.assign(this, { x, y, width: w, height: h });
  }
}
const Font = new Proxy(
  {},
  {
    get: (_, k) => (n) => ({
      size: n,
      css: `${/^bold/.test(k) ? 700 : /^semi/.test(k) ? 600 : 500} ${n}px ui-rounded, system-ui`,
    }),
  },
);
class Path {
  p = new Path2D();
  move(a) {
    this.p.moveTo(a.x, a.y);
  }
  addLine(a) {
    this.p.lineTo(a.x, a.y);
  }
  closeSubpath() {
    this.p.closePath();
  }
  addRoundedRect(r, a) {
    this.p.roundRect(r.x, r.y, r.width, r.height, a);
  }
}
class DrawContext {
  set size(s) {
    this.s = s;
    this.e = document.createElement('canvas');
    this.e.width = s.width * 3;
    this.e.height = s.height * 3;
    this.c = this.e.getContext('2d');
    this.c.scale(3, 3);
  }
  setFillColor(c) {
    this.c.fillStyle = c.css;
  }
  setStrokeColor(c) {
    this.c.strokeStyle = c.css;
  }
  setLineWidth(w) {
    this.c.lineWidth = w;
  }
  addPath(p) {
    this.p = p.p;
  }
  fillPath() {
    this.c.fill(this.p);
  }
  strokePath() {
    this.c.stroke(this.p);
  }
  #el(r) {
    this.c.beginPath();
    this.c.ellipse(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2, 0, 0, 7);
  }
  fillEllipse(r) {
    this.#el(r);
    this.c.fill();
  }
  strokeEllipse(r) {
    this.#el(r);
    this.c.stroke();
  }
  fillRect(r) {
    this.c.fillRect(r.x, r.y, r.width, r.height);
  }
  setFont(f) {
    this.f = f;
  }
  setTextColor(c) {
    this.t = c.css;
  }
  setTextAlignedCenter() {
    this.a = 'center';
  }
  setTextAlignedLeft() {
    this.a = 'left';
  }
  setTextAlignedRight() {
    this.a = 'right';
  }
  drawTextInRect(s, r) {
    const c = this.c;
    c.font = this.f.css;
    c.fillStyle = this.t;
    c.textAlign = this.a;
    c.textBaseline = 'alphabetic';
    if (c.measureText(s).width > r.width + 0.5) window.overflow.push(s);
    c.fillText(
      s,
      r.x + (this.a === 'center' ? r.width / 2 : this.a === 'right' ? r.width : 0),
      r.y + this.f.size * 0.952,
    );
  }
  getImage() {
    return this.e;
  }
}
class Box {
  constructor(tag = 'div') {
    this.e = document.createElement(tag);
    Object.assign(this.e.style, { display: 'flex', flexDirection: 'row', flexShrink: 0, boxSizing: 'border-box' });
  }
  #add(b) {
    this.e.append(b.e);
    return b;
  }
  addStack() {
    return this.#add(new Box());
  }
  addText(t) {
    const b = this.#add(new Box());
    b.e.textContent = t;
    return b;
  }
  addDate(d) {
    return this.addText(((m) => `${m} min, 12 sec`)(Math.floor((Date.now() - d) / 6e4)));
  }
  addImage(c) {
    const b = this.#add(new Box());
    b.e.append(c);
    b.img = c;
    // Like Scriptable, a picture with no size set stretches to the width it has
    queueMicrotask(() => {
      if (!c.style.width) c.style.width = b.e.style.width = '100%';
    });
    return b;
  }
  addSpacer(n) {
    const b = this.#add(new Box());
    if (n == null) b.e.style.flexGrow = 1;
    else b.e.style.height = px(n);
  }
  layoutVertically() {
    this.e.style.flexDirection = 'column';
  }
  centerAlignContent() {
    this.e.style.alignItems = 'center';
  }
  centerAlignText() {
    this.e.style.justifyContent = 'center';
    this.e.style.width = '100%';
  }
  applyRelativeStyle() {}
  rightAlignText() {
    this.e.style.textAlign = 'right';
  }
  setPadding(...p) {
    this.e.style.padding = p.map(px).join(' ');
  }
  set size(s) {
    this.e.style.width = s.width ? px(s.width) : '100%';
    this.e.style.height = px(s.height);
  }
  set imageSize(s) {
    this.img.style.width = px(s.width);
    this.img.style.height = px(s.height);
  }
  set backgroundImage(i) {
    this.e.style.backgroundImage = `url(${i.src || i.toDataURL()})`;
    this.e.style.backgroundSize = 'cover';
    this.e.style.backgroundPosition = 'center';
  }
  set backgroundColor(c) {
    this.e.style.background = c.css;
  }
  set font(f) {
    this.e.style.font = f.css;
  }
  set textColor(c) {
    this.e.style.color = c.css;
  }
  set spacing(n) {
    this.e.style.gap = px(n);
  }
}
class ListWidget extends Box {
  constructor() {
    super();
    this.layoutVertically();
  }
}
const FileManager = {
    local: () => ({
      joinPath: (a, b) => a + b,
      libraryDirectory: () => '',
      writeString: () => {},
      fileExists: () => false,
    }),
  },
  Device = { screenSize: () => new Size(window.phone[0], window.phone[1]) };
class Request {
  constructor(u) {
    this.u = u;
  }
  async loadString() {
    this.response = { statusCode: window.code || 200 };
    return JSON.stringify({ readings: window.data });
  }
}
class Alert {}
const Script = { setWidget: (w) => (window.result = w), complete() {} };
window.run = async (code, family, [w, h], label, param) => {
  await new (Object.getPrototypeOf(async () => {}).constructor)(
    'config',
    'args',
    'Color',
    'Point',
    'Size',
    'Rect',
    'Font',
    'Path',
    'DrawContext',
    'ListWidget',
    'FileManager',
    'Device',
    'Request',
    'Alert',
    'Script',
    code,
  )(
    { runsInWidget: true, widgetFamily: family },
    { widgetParameter: param || null },
    Color,
    Point,
    Size,
    Rect,
    Font,
    Path,
    DrawContext,
    ListWidget,
    FileManager,
    Device,
    Request,
    Alert,
    Script,
  );
  const f = document.createElement('figure'),
    b = window.result.e;
  Object.assign(b.style, {
    width: px(w),
    height: px(h),
    overflow: 'hidden',
    justifyContent: 'center',
    borderRadius: family.startsWith('acc') ? (family.endsWith('Circular') ? '50%' : '6px') : '24px',
  });
  if (family.endsWith('Circular')) {
    b.style.background = '#ffffff33';
    b.style.justifyContent = 'center';
  }
  f.append(b, Object.assign(document.createElement('figcaption'), { textContent: label }));
  document.body.append(f);
  if (b.scrollHeight > h + 1 || b.scrollWidth > w + 1)
    window.overflow.push(`${label} box ${b.scrollWidth}x${b.scrollHeight}`);
};
