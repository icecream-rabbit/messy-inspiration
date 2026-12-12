import {
  CreativeCanvasShapeStyleMode,
  CreativeCanvasShapeType,
} from '../types/models';

export type ShapeGroupCategoryKey =
  | 'basic'
  | 'lines_arrows'
  | 'stars_decorative'
  | 'additional';

export interface ShapeGroupDefinition {
  category: ShapeGroupCategoryKey;
  shapes: CreativeCanvasShapeType[];
}

export const SHAPE_LIBRARY_GROUPS: ShapeGroupDefinition[] = [
  {
    category: 'basic',
    shapes: [
      'rectangle',
      'rounded_rect',
      'square',
      'circle',
      'ellipse',
      'triangle',
      'right_triangle',
      'diamond',
      'pentagon',
      'hexagon',
      'octagon',
    ],
  },
  {
    category: 'lines_arrows',
    shapes: [
      'line_straight',
      'line_dashed',
      'line_dotted',
      'arrow_single',
      'arrow_double',
      'arrow_curved',
    ],
  },
  {
    category: 'stars_decorative',
    shapes: [
      'star_5',
      'star_6',
      'star_8',
      'heart',
      'speech_bubble',
      'cloud',
      'lightning',
      'cross_plus',
      'bracket_left',
      'bracket_right',
    ],
  },
  {
    category: 'additional',
    shapes: ['trapezoid', 'parallelogram', 'cylinder', 'arch', 'crescent'],
  },
];

const LINE_ARROW_SET = new Set<CreativeCanvasShapeType>([
  'line_straight',
  'line_dashed',
  'line_dotted',
  'arrow_single',
  'arrow_double',
  'arrow_curved',
  'bracket_left',
  'bracket_right',
]);

export function isOpenStrokeShape(shapeType: CreativeCanvasShapeType): boolean {
  return LINE_ARROW_SET.has(shapeType);
}

export function isLineOrArrowShape(shapeType: CreativeCanvasShapeType): boolean {
  return (
    shapeType === 'line_straight' ||
    shapeType === 'line_dashed' ||
    shapeType === 'line_dotted' ||
    shapeType === 'arrow_single' ||
    shapeType === 'arrow_double' ||
    shapeType === 'arrow_curved'
  );
}

export function isSquareAspectShape(shapeType: CreativeCanvasShapeType): boolean {
  return (
    shapeType === 'square' ||
    shapeType === 'circle' ||
    shapeType === 'star_5' ||
    shapeType === 'star_6' ||
    shapeType === 'star_8' ||
    shapeType === 'pentagon' ||
    shapeType === 'hexagon' ||
    shapeType === 'octagon' ||
    shapeType === 'cross_plus'
  );
}

export function getDefaultShapeSize(shapeType: CreativeCanvasShapeType): {
  width: number;
  height: number;
} {
  if (isLineOrArrowShape(shapeType)) {
    return shapeType === 'arrow_curved'
      ? { width: 180, height: 90 }
      : { width: 180, height: 48 };
  }
  if (shapeType === 'bracket_left' || shapeType === 'bracket_right') {
    return { width: 56, height: 150 };
  }
  if (isSquareAspectShape(shapeType)) {
    return { width: 140, height: 140 };
  }
  if (shapeType === 'cylinder') {
    return { width: 140, height: 165 };
  }
  return { width: 180, height: 120 };
}

export interface ShapeSvgPrimitive {
  tag: 'rect' | 'ellipse' | 'polygon' | 'path' | 'line';
  role: 'body' | 'stroke_only' | 'arrowhead';
  attrs: Record<string, string | number>;
}

function regularPolygonPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  sides: number,
  startDeg: number
): string {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const rad = ((startDeg + (360 / sides) * i) * Math.PI) / 180;
    const x = cx + rx * Math.cos(rad);
    const y = cy + ry * Math.sin(rad);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

function starPolygonPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pointsCount: number,
  innerRatio: number
): string {
  const pts: string[] = [];
  const total = pointsCount * 2;
  for (let i = 0; i < total; i++) {
    const rad = ((-90 + (360 / total) * i) * Math.PI) / 180;
    const scale = i % 2 === 0 ? 1 : innerRatio;
    const x = cx + rx * scale * Math.cos(rad);
    const y = cy + ry * scale * Math.sin(rad);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

function buildArrowHeadPath(
  tipX: number,
  tipY: number,
  angleRad: number,
  headLen: number,
  headHalfW: number
): string {
  const bx = tipX - headLen * Math.cos(angleRad);
  const by = tipY - headLen * Math.sin(angleRad);
  const nx = -Math.sin(angleRad) * headHalfW;
  const ny = Math.cos(angleRad) * headHalfW;
  return `M ${(bx + nx).toFixed(1)} ${(by + ny).toFixed(1)} L ${tipX.toFixed(1)} ${tipY.toFixed(1)} L ${(bx - nx).toFixed(1)} ${(by - ny).toFixed(1)} Z`;
}

export function buildShapePrimitives(
  shapeType: CreativeCanvasShapeType,
  rawW: number,
  rawH: number,
  strokeWidth = 2
): ShapeSvgPrimitive[] {
  const w = Math.max(12, rawW);
  const h = Math.max(12, rawH);
  const sw = Math.max(0.5, strokeWidth);
  const pad = sw / 2 + 1;
  const iw = Math.max(4, w - pad * 2);
  const ih = Math.max(4, h - pad * 2);
  const cx = w / 2;
  const cy = h / 2;
  const rx = iw / 2;
  const ry = ih / 2;

  switch (shapeType) {
    case 'rectangle':
    case 'square':
      return [
        {
          tag: 'rect',
          role: 'body',
          attrs: { x: pad, y: pad, width: iw, height: ih, rx: 3 },
        },
      ];

    case 'rounded_rect':
      return [
        {
          tag: 'rect',
          role: 'body',
          attrs: {
            x: pad,
            y: pad,
            width: iw,
            height: ih,
            rx: Number(Math.min(18, Math.min(iw, ih) * 0.22).toFixed(1)),
          },
        },
      ];

    case 'circle':
    case 'ellipse':
      return [
        {
          tag: 'ellipse',
          role: 'body',
          attrs: {
            cx: cx.toFixed(1),
            cy: cy.toFixed(1),
            rx: rx.toFixed(1),
            ry: ry.toFixed(1),
          },
        },
      ];

    case 'triangle':
      return [
        {
          tag: 'polygon',
          role: 'body',
          attrs: {
            points: `${cx.toFixed(1)},${pad.toFixed(1)} ${(w - pad).toFixed(1)},${(h - pad).toFixed(1)} ${pad.toFixed(1)},${(h - pad).toFixed(1)}`,
          },
        },
      ];

    case 'right_triangle':
      return [
        {
          tag: 'polygon',
          role: 'body',
          attrs: {
            points: `${pad.toFixed(1)},${pad.toFixed(1)} ${(w - pad).toFixed(1)},${(h - pad).toFixed(1)} ${pad.toFixed(1)},${(h - pad).toFixed(1)}`,
          },
        },
      ];

    case 'diamond':
      return [
        {
          tag: 'polygon',
          role: 'body',
          attrs: {
            points: `${cx.toFixed(1)},${pad.toFixed(1)} ${(w - pad).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(h - pad).toFixed(1)} ${pad.toFixed(1)},${cy.toFixed(1)}`,
          },
        },
      ];

    case 'pentagon':
      return [
        {
          tag: 'polygon',
          role: 'body',
          attrs: { points: regularPolygonPoints(cx, cy + ih * 0.04, rx, ry * 0.96, 5, -90) },
        },
      ];

    case 'hexagon':
      return [
        {
          tag: 'polygon',
          role: 'body',
          attrs: { points: regularPolygonPoints(cx, cy, rx, ry, 6, -90) },
        },
      ];

    case 'octagon':
      return [
        {
          tag: 'polygon',
          role: 'body',
          attrs: { points: regularPolygonPoints(cx, cy, rx, ry, 8, -67.5) },
        },
      ];

    case 'star_5':
      return [
        {
          tag: 'polygon',
          role: 'body',
          attrs: { points: starPolygonPoints(cx, cy + ih * 0.04, rx, ry, 5, 0.42) },
        },
      ];

    case 'star_6':
      return [
        {
          tag: 'polygon',
          role: 'body',
          attrs: { points: starPolygonPoints(cx, cy, rx, ry, 6, 0.52) },
        },
      ];

    case 'star_8':
      return [
        {
          tag: 'polygon',
          role: 'body',
          attrs: { points: starPolygonPoints(cx, cy, rx, ry, 8, 0.56) },
        },
      ];

    case 'heart': {
      const topY = pad + ih * 0.28;
      const d = [
        `M ${cx.toFixed(1)} ${(h - pad).toFixed(1)}`,
        `C ${(pad + iw * 0.1).toFixed(1)} ${(pad + ih * 0.72).toFixed(1)}, ${pad.toFixed(1)} ${(pad + ih * 0.44).toFixed(1)}, ${pad.toFixed(1)} ${topY.toFixed(1)}`,
        `C ${pad.toFixed(1)} ${(pad + ih * 0.08).toFixed(1)}, ${(pad + iw * 0.22).toFixed(1)} ${pad.toFixed(1)}, ${(pad + iw * 0.36).toFixed(1)} ${pad.toFixed(1)}`,
        `C ${(pad + iw * 0.44).toFixed(1)} ${pad.toFixed(1)}, ${cx.toFixed(1)} ${(pad + ih * 0.14).toFixed(1)}, ${cx.toFixed(1)} ${(pad + ih * 0.22).toFixed(1)}`,
        `C ${cx.toFixed(1)} ${(pad + ih * 0.14).toFixed(1)}, ${(pad + iw * 0.56).toFixed(1)} ${pad.toFixed(1)}, ${(pad + iw * 0.64).toFixed(1)} ${pad.toFixed(1)}`,
        `C ${(pad + iw * 0.78).toFixed(1)} ${pad.toFixed(1)}, ${(w - pad).toFixed(1)} ${(pad + ih * 0.08).toFixed(1)}, ${(w - pad).toFixed(1)} ${topY.toFixed(1)}`,
        `C ${(w - pad).toFixed(1)} ${(pad + ih * 0.44).toFixed(1)}, ${(w - pad - iw * 0.1).toFixed(1)} ${(pad + ih * 0.72).toFixed(1)}, ${cx.toFixed(1)} ${(h - pad).toFixed(1)}`,
        'Z',
      ].join(' ');
      return [{ tag: 'path', role: 'body', attrs: { d } }];
    }

    case 'speech_bubble': {
      const r = Math.min(14, iw * 0.14, ih * 0.16);
      const bodyBottom = pad + ih * 0.78;
      const tailX1 = pad + iw * 0.2;
      const tailTipX = pad + iw * 0.14;
      const tailX2 = pad + iw * 0.36;
      const right = w - pad;
      const d = [
        `M ${(pad + r).toFixed(1)} ${pad.toFixed(1)}`,
        `L ${(right - r).toFixed(1)} ${pad.toFixed(1)}`,
        `Q ${right.toFixed(1)} ${pad.toFixed(1)} ${right.toFixed(1)} ${(pad + r).toFixed(1)}`,
        `L ${right.toFixed(1)} ${(bodyBottom - r).toFixed(1)}`,
        `Q ${right.toFixed(1)} ${bodyBottom.toFixed(1)} ${(right - r).toFixed(1)} ${bodyBottom.toFixed(1)}`,
        `L ${tailX2.toFixed(1)} ${bodyBottom.toFixed(1)}`,
        `L ${tailTipX.toFixed(1)} ${(h - pad).toFixed(1)}`,
        `L ${tailX1.toFixed(1)} ${bodyBottom.toFixed(1)}`,
        `L ${(pad + r).toFixed(1)} ${bodyBottom.toFixed(1)}`,
        `Q ${pad.toFixed(1)} ${bodyBottom.toFixed(1)} ${pad.toFixed(1)} ${(bodyBottom - r).toFixed(1)}`,
        `L ${pad.toFixed(1)} ${(pad + r).toFixed(1)}`,
        `Q ${pad.toFixed(1)} ${pad.toFixed(1)} ${(pad + r).toFixed(1)} ${pad.toFixed(1)}`,
        'Z',
      ].join(' ');
      return [{ tag: 'path', role: 'body', attrs: { d } }];
    }

    case 'cloud': {
      const x = (u: number) => (pad + iw * u).toFixed(1);
      const y = (v: number) => (pad + ih * v).toFixed(1);
      const d = [
        `M ${x(0.24)} ${y(0.84)}`,
        `C ${x(0.08)} ${y(0.84)}, ${x(0.02)} ${y(0.7)}, ${x(0.04)} ${y(0.56)}`,
        `C ${x(0.05)} ${y(0.42)}, ${x(0.15)} ${y(0.34)}, ${x(0.25)} ${y(0.36)}`,
        `C ${x(0.28)} ${y(0.18)}, ${x(0.42)} ${y(0.1)}, ${x(0.56)} ${y(0.14)}`,
        `C ${x(0.68)} ${y(0.1)}, ${x(0.82)} ${y(0.2)}, ${x(0.82)} ${y(0.38)}`,
        `C ${x(0.93)} ${y(0.4)}, ${x(0.99)} ${y(0.53)}, ${x(0.96)} ${y(0.66)}`,
        `C ${x(0.94)} ${y(0.79)}, ${x(0.84)} ${y(0.84)}, ${x(0.74)} ${y(0.84)}`,
        'Z',
      ].join(' ');
      return [{ tag: 'path', role: 'body', attrs: { d } }];
    }

    case 'lightning': {
      const x = (u: number) => (pad + iw * u).toFixed(1);
      const y = (v: number) => (pad + ih * v).toFixed(1);
      const pts = [
        `${x(0.56)},${y(0.0)}`,
        `${x(0.18)},${y(0.54)}`,
        `${x(0.46)},${y(0.54)}`,
        `${x(0.36)},${y(1.0)}`,
        `${x(0.82)},${y(0.42)}`,
        `${x(0.53)},${y(0.42)}`,
      ].join(' ');
      return [{ tag: 'polygon', role: 'body', attrs: { points: pts } }];
    }

    case 'cross_plus': {
      const a = 0.33;
      const b = 0.67;
      const x = (u: number) => (pad + iw * u).toFixed(1);
      const y = (v: number) => (pad + ih * v).toFixed(1);
      const pts = [
        `${x(a)},${y(0)}`,
        `${x(b)},${y(0)}`,
        `${x(b)},${y(a)}`,
        `${x(1)},${y(a)}`,
        `${x(1)},${y(b)}`,
        `${x(b)},${y(b)}`,
        `${x(b)},${y(1)}`,
        `${x(a)},${y(1)}`,
        `${x(a)},${y(b)}`,
        `${x(0)},${y(b)}`,
        `${x(0)},${y(a)}`,
        `${x(a)},${y(a)}`,
      ].join(' ');
      return [{ tag: 'polygon', role: 'body', attrs: { points: pts } }];
    }

    case 'bracket_left': {
      const x = (u: number) => (pad + iw * u).toFixed(1);
      const y = (v: number) => (pad + ih * v).toFixed(1);
      const d = [
        `M ${x(0.85)} ${y(0.02)}`,
        `Q ${x(0.48)} ${y(0.02)} ${x(0.48)} ${y(0.18)}`,
        `L ${x(0.48)} ${y(0.38)}`,
        `Q ${x(0.48)} ${y(0.5)} ${x(0.15)} ${y(0.5)}`,
        `Q ${x(0.48)} ${y(0.5)} ${x(0.48)} ${y(0.62)}`,
        `L ${x(0.48)} ${y(0.82)}`,
        `Q ${x(0.48)} ${y(0.98)} ${x(0.85)} ${y(0.98)}`,
      ].join(' ');
      return [{ tag: 'path', role: 'stroke_only', attrs: { d, strokeLinecap: 'round', strokeLinejoin: 'round' } }];
    }

    case 'bracket_right': {
      const x = (u: number) => (pad + iw * u).toFixed(1);
      const y = (v: number) => (pad + ih * v).toFixed(1);
      const d = [
        `M ${x(0.15)} ${y(0.02)}`,
        `Q ${x(0.52)} ${y(0.02)} ${x(0.52)} ${y(0.18)}`,
        `L ${x(0.52)} ${y(0.38)}`,
        `Q ${x(0.52)} ${y(0.5)} ${x(0.85)} ${y(0.5)}`,
        `Q ${x(0.52)} ${y(0.5)} ${x(0.52)} ${y(0.62)}`,
        `L ${x(0.52)} ${y(0.82)}`,
        `Q ${x(0.52)} ${y(0.98)} ${x(0.15)} ${y(0.98)}`,
      ].join(' ');
      return [{ tag: 'path', role: 'stroke_only', attrs: { d, strokeLinecap: 'round', strokeLinejoin: 'round' } }];
    }

    case 'trapezoid':
      return [
        {
          tag: 'polygon',
          role: 'body',
          attrs: {
            points: `${(pad + iw * 0.18).toFixed(1)},${pad.toFixed(1)} ${(w - pad - iw * 0.18).toFixed(1)},${pad.toFixed(1)} ${(w - pad).toFixed(1)},${(h - pad).toFixed(1)} ${pad.toFixed(1)},${(h - pad).toFixed(1)}`,
          },
        },
      ];

    case 'parallelogram':
      return [
        {
          tag: 'polygon',
          role: 'body',
          attrs: {
            points: `${(pad + iw * 0.2).toFixed(1)},${pad.toFixed(1)} ${(w - pad).toFixed(1)},${pad.toFixed(1)} ${(w - pad - iw * 0.2).toFixed(1)},${(h - pad).toFixed(1)} ${pad.toFixed(1)},${(h - pad).toFixed(1)}`,
          },
        },
      ];

    case 'cylinder': {
      const capRy = Math.max(4, Math.min(ih * 0.18, 22));
      const topY = pad + capRy;
      const botY = h - pad - capRy;
      const bodyPath = [
        `M ${pad.toFixed(1)} ${topY.toFixed(1)}`,
        `A ${rx.toFixed(1)} ${capRy.toFixed(1)} 0 0 1 ${(w - pad).toFixed(1)} ${topY.toFixed(1)}`,
        `L ${(w - pad).toFixed(1)} ${botY.toFixed(1)}`,
        `A ${rx.toFixed(1)} ${capRy.toFixed(1)} 0 0 1 ${pad.toFixed(1)} ${botY.toFixed(1)}`,
        'Z',
      ].join(' ');
      const capArc = `M ${pad.toFixed(1)} ${topY.toFixed(1)} A ${rx.toFixed(1)} ${capRy.toFixed(1)} 0 0 0 ${(w - pad).toFixed(1)} ${topY.toFixed(1)}`;
      return [
        { tag: 'path', role: 'body', attrs: { d: bodyPath } },
        { tag: 'path', role: 'stroke_only', attrs: { d: capArc } },
      ];
    }

    case 'arch': {
      const archR = Math.min(rx, ih * 0.52);
      const springY = pad + archR;
      const d = [
        `M ${pad.toFixed(1)} ${(h - pad).toFixed(1)}`,
        `L ${pad.toFixed(1)} ${springY.toFixed(1)}`,
        `A ${rx.toFixed(1)} ${archR.toFixed(1)} 0 0 1 ${(w - pad).toFixed(1)} ${springY.toFixed(1)}`,
        `L ${(w - pad).toFixed(1)} ${(h - pad).toFixed(1)}`,
        'Z',
      ].join(' ');
      return [{ tag: 'path', role: 'body', attrs: { d } }];
    }

    case 'crescent': {
      // Crescent moon pointing left/upward using two elliptical arcs
      const x = (u: number) => (pad + iw * u).toFixed(1);
      const y = (v: number) => (pad + ih * v).toFixed(1);
      const d = [
        `M ${x(0.68)} ${y(0.06)}`,
        `A ${(rx * 0.94).toFixed(1)} ${(ry * 0.94).toFixed(1)} 0 1 0 ${x(0.68)} ${y(0.94)}`,
        `A ${(rx * 0.7).toFixed(1)} ${(ry * 0.72).toFixed(1)} 0 1 1 ${x(0.68)} ${y(0.06)}`,
        'Z',
      ].join(' ');
      return [{ tag: 'path', role: 'body', attrs: { d } }];
    }

    case 'line_straight':
      return [
        {
          tag: 'line',
          role: 'stroke_only',
          attrs: {
            x1: pad.toFixed(1),
            y1: cy.toFixed(1),
            x2: (w - pad).toFixed(1),
            y2: cy.toFixed(1),
            strokeLinecap: 'round',
          },
        },
      ];

    case 'line_dashed':
      return [
        {
          tag: 'line',
          role: 'stroke_only',
          attrs: {
            x1: pad.toFixed(1),
            y1: cy.toFixed(1),
            x2: (w - pad).toFixed(1),
            y2: cy.toFixed(1),
            strokeLinecap: 'round',
            strokeDasharray: `${Math.max(5, Math.round(sw * 2.8))} ${Math.max(4, Math.round(sw * 2))}`,
          },
        },
      ];

    case 'line_dotted':
      return [
        {
          tag: 'line',
          role: 'stroke_only',
          attrs: {
            x1: pad.toFixed(1),
            y1: cy.toFixed(1),
            x2: (w - pad).toFixed(1),
            y2: cy.toFixed(1),
            strokeLinecap: 'round',
            strokeDasharray: `0.1 ${Math.max(5, Math.round(sw * 2.4))}`,
          },
        },
      ];

    case 'arrow_single': {
      const headLen = Math.min(iw * 0.35, Math.max(7, sw * 3.2));
      const headHalfW = headLen * 0.55;
      const tipX = w - pad;
      const lineEnd = Math.max(pad, tipX - headLen * 0.65);
      return [
        {
          tag: 'line',
          role: 'stroke_only',
          attrs: {
            x1: pad.toFixed(1),
            y1: cy.toFixed(1),
            x2: lineEnd.toFixed(1),
            y2: cy.toFixed(1),
            strokeLinecap: 'round',
          },
        },
        {
          tag: 'path',
          role: 'arrowhead',
          attrs: { d: buildArrowHeadPath(tipX, cy, 0, headLen, headHalfW) },
        },
      ];
    }

    case 'arrow_double': {
      const headLen = Math.min(iw * 0.28, Math.max(7, sw * 3.1));
      const headHalfW = headLen * 0.55;
      const startX = pad;
      const endX = w - pad;
      return [
        {
          tag: 'line',
          role: 'stroke_only',
          attrs: {
            x1: (startX + headLen * 0.65).toFixed(1),
            y1: cy.toFixed(1),
            x2: Math.max(startX + headLen * 0.65, endX - headLen * 0.65).toFixed(1),
            y2: cy.toFixed(1),
            strokeLinecap: 'round',
          },
        },
        {
          tag: 'path',
          role: 'arrowhead',
          attrs: { d: buildArrowHeadPath(startX, cy, Math.PI, headLen, headHalfW) },
        },
        {
          tag: 'path',
          role: 'arrowhead',
          attrs: { d: buildArrowHeadPath(endX, cy, 0, headLen, headHalfW) },
        },
      ];
    }

    case 'arrow_curved': {
      const headLen = Math.min(iw * 0.28, Math.max(7, sw * 3));
      const headHalfW = headLen * 0.55;
      const sx = pad + iw * 0.04;
      const sy = h - pad - ih * 0.16;
      const qx = cx;
      const qy = pad - ih * 0.15;
      const ex = w - pad - iw * 0.04;
      const ey = h - pad - ih * 0.24;
      const angle = Math.atan2(ey - qy, ex - qx);
      return [
        {
          tag: 'path',
          role: 'stroke_only',
          attrs: {
            d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${qx.toFixed(1)} ${qy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
            strokeLinecap: 'round',
          },
        },
        {
          tag: 'path',
          role: 'arrowhead',
          attrs: { d: buildArrowHeadPath(ex + Math.cos(angle) * 2, ey + Math.sin(angle) * 2, angle, headLen, headHalfW) },
        },
      ];
    }
  }
}

export function resolveShapePaint(params: {
  shapeType: CreativeCanvasShapeType;
  styleMode?: CreativeCanvasShapeStyleMode;
  fillHex: string;
  fillOpacity?: number;
  strokeHex: string;
  strokeWidth?: number;
}) {
  const {
    shapeType,
    styleMode = 'filled_outline',
    fillHex,
    fillOpacity = 1,
    strokeHex,
    strokeWidth = 2,
  } = params;

  const openOnly = isOpenStrokeShape(shapeType);
  const showFill = !openOnly && styleMode !== 'outline';
  const showOutline = openOnly || styleMode !== 'filled';

  return {
    fill: showFill ? fillHex : 'none',
    fillOpacity: showFill ? Math.max(0, Math.min(1, fillOpacity)) : 0,
    stroke: showOutline ? strokeHex : 'none',
    strokeWidth: showOutline ? Math.max(1, strokeWidth) : 0,
    arrowheadFill: strokeHex,
  };
}
