// A self-contained vector fixture with transparent edges and a moving orbit.
export function letterAnimation(width = 640, height = 640) {
  const fixed = (k: number | number[]) => ({ a: 0, k });
  const ice = [0.49, 0.71, 1, 1];
  const blue = [0.21, 0.48, 0.97, 1];
  const white = [0.94, 0.98, 1, 1];
  const star = (radius: number) => ({
    ty: "sr",
    sy: 1,
    d: 1,
    pt: fixed(4),
    p: fixed([0, 0]),
    r: fixed(0),
    or: fixed(radius),
    os: fixed(0),
    ir: fixed(radius * 0.24),
    is: fixed(68),
  });
  const ellipse = (w: number, h = w) => ({
    ty: "el",
    d: 1,
    p: fixed([0, 0]),
    s: fixed([w, h]),
  });
  const fill = (color: number[]) => ({
    ty: "fl",
    c: fixed(color),
    o: fixed(100),
    r: 1,
  });
  const line = (weight: number) => ({
    ty: "st",
    c: fixed(ice),
    o: fixed(100),
    w: fixed(weight),
    lc: 2,
    lj: 2,
  });
  const scale = Math.min(width, height) / 640;
  const layers: object[] = [];
  function layer(
    shapes: object[],
    opacity = 100,
    rotation = 0,
    x = 0,
    y = 0,
    spin = false,
  ) {
    layers.push({
      ddd: 0,
      ind: layers.length + 1,
      ty: 4,
      sr: 1,
      ip: 0,
      op: 180,
      st: 0,
      ks: {
        o: fixed(opacity),
        r: spin
          ? {
              a: 1,
              k: [
                {
                  t: 0,
                  s: [rotation],
                  e: [rotation + 180],
                  i: { x: [0.7], y: [0.7] },
                  o: { x: [0.3], y: [0.3] },
                },
                { t: 180, s: [rotation + 180] },
              ],
            }
          : fixed(rotation),
        p: fixed([width / 2 + x * scale, height / 2 + y * scale, 0]),
        a: fixed([0, 0, 0]),
        s: fixed([scale * 100, scale * 100, 100]),
      },
      shapes,
    });
  }
  layer([star(116), fill(white)]);
  layer([star(139), fill(ice)]);
  layer([star(80), fill(ice)], 70, 45);
  layer([star(156), fill(blue)], 45);
  for (const [x, y, size] of [
    [168, -113, 28],
    [-165, 108, 17],
    [-127, -172, 13],
    [103, 159, 10],
  ])
    layer([star(size), fill(white)], 100, 0, x, y);
  layer([ellipse(568, 150), line(3)], 95, -21);
  layer([ellipse(524, 184), line(1.5)], 65, -29, 0, 0, true);
  layer([ellipse(392), line(1.3)], 80);
  layer([ellipse(422), line(1)], 50);
  for (let i = 0; i < 46; i++) {
    const angle = i * 2.4;
    const distance = 152 + ((i * 79) % 144);
    layer(
      [ellipse(i % 5 === 0 ? 8 : 3), fill(ice)],
      45 + (i % 6) * 10,
      0,
      distance * Math.cos(angle),
      distance * Math.sin(angle),
    );
  }
  for (let i = 1; i <= 28; i++)
    layer([ellipse(40 + i * 19), fill(blue)], 6 - i / 5);
  return { v: "5.13.0", fr: 30, ip: 0, op: 180, w: width, h: height, layers };
}
