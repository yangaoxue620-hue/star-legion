// 通用绘制工具。所有屏幕坐标均为 CSS 像素，缩放只在 Canvas 外层设置一次。
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const TAU = Math.PI * 2;
export const mix = (a, b, t) => a + (b - a) * t;
export const fract = n => n - Math.floor(n);
export const noise = n => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453123);
export const art = name => document.getElementById('art-' + name);

export function surface(width, height, painter) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const c = canvas.getContext('2d');
  c.imageSmoothingQuality = 'high';
  if (painter) painter(c, canvas.width, canvas.height);
  return canvas;
}

// 在原画坐标里指定裁片，编码贴图时可以等比缩小而无需重新定位。
export function sprite(sheet, refWidth, refHeight, x, y, w, h, size = 192) {
  const sx = sheet.naturalWidth / refWidth;
  const sy = sheet.naturalHeight / refHeight;
  return surface(w * size / h, size, (c, width, height) => {
    c.drawImage(sheet, x*sx, y*sy, w*sx, h*sy, 0, 0, width, height);
  });
}

// 在加载时生成分级缩略图，轨道上很远的角色和队员缩小后仍保持平滑。
export function mipmap(image) {
  let layer=image;
  while (layer.height>=55) {
    const smaller=surface(layer.width*.5,layer.height*.5,(g,w,h)=>g.drawImage(layer,0,0,w,h));
    layer.halfRes=smaller;
    layer=smaller;
  }
  return image;
}

export function stamp(c, img, x, y, h, pivotX = .5, pivotY = 1) {
  const width = h * img.width / img.height;
  const pixels=h*(c.screenRatio||1);
  while(img.halfRes && img.halfRes.height>=pixels*.96) img=img.halfRes;
  c.drawImage(img, x - width * pivotX, y - h * pivotY, width, h);
}

export function path(c, points, fill, edge, thickness = 1) {
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i=2; i<points.length; i+=2) c.lineTo(points[i],points[i+1]);
  c.closePath();
  if (fill) { c.fillStyle=fill; c.fill(); }
  if (edge) { c.strokeStyle=edge; c.lineWidth=thickness; c.stroke(); }
}

export function roundBox(c, x, y, w, h, r, fill, edge, thickness = 1) {
  c.beginPath();
  c.roundRect(x, y, w, h, Math.min(r, Math.abs(w)/2, Math.abs(h)/2));
  if (fill) { c.fillStyle=fill; c.fill(); }
  if (edge) { c.strokeStyle=edge; c.lineWidth=thickness; c.stroke(); }
}

export function oval(c, x, y, rx, ry, fill, edge, thickness = 1) {
  c.beginPath();
  c.ellipse(x,y,rx,ry,0,0,TAU);
  if (fill) { c.fillStyle=fill;c.fill(); }
  if (edge) { c.strokeStyle=edge;c.lineWidth=thickness;c.stroke(); }
}

export function label(c, str, x, y, size, color, outline = '#062957', stroke = .16, maxWidth = 1e4) {
  c.font = '900 ' + size.toFixed(1) + 'px Arial, "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
  c.textAlign='center';
  c.textBaseline='middle';
  c.lineJoin='round';
  if (outline) {
    c.lineWidth = Math.max(1, size*stroke);
    c.strokeStyle = outline;
    c.strokeText(str,x,y,maxWidth);
  }
  c.fillStyle = color;
  c.fillText(str,x,y,maxWidth);
}

export function vertical(c, top, bottom, stops) {
  const g = c.createLinearGradient(0,top,0,bottom);
  for(const [offset,color] of stops) g.addColorStop(offset,color);
  return g;
}

export function glow(color) {
  return surface(96,96,c=>{
    const g=c.createRadialGradient(48,48,0,48,48,48);
    g.addColorStop(0,color);
    g.addColorStop(.32,color+'8c');
    g.addColorStop(1,color+'00');
    c.fillStyle=g;
    c.fillRect(0,0,96,96);
  });
}

export function sparkle(c, x,y,r,color) {
  path(c,[x,y-r,x+r*.23,y-r*.23,x+r*.88,y,x+r*.23,y+r*.23,x,y+r,x-r*.23,y+r*.23,x-r*.88,y,x-r*.23,y-r*.23],color);
}
