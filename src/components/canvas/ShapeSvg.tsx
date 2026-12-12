import React from 'react';
import {
  CreativeCanvasShapeStyleMode,
  CreativeCanvasShapeType,
} from '../../types/models';
import {
  buildShapePrimitives,
  resolveShapePaint,
} from '../../utils/canvasShapes';

interface ShapeElementSvgProps {
  shapeType: CreativeCanvasShapeType;
  width: number;
  height: number;
  fillHex: string;
  fillOpacity?: number;
  strokeHex: string;
  strokeWidth?: number;
  styleMode?: CreativeCanvasShapeStyleMode;
  className?: string;
}

export const ShapeElementSvg: React.FC<ShapeElementSvgProps> = ({
  shapeType,
  width,
  height,
  fillHex,
  fillOpacity = 1,
  strokeHex,
  strokeWidth = 2,
  styleMode = 'filled_outline',
  className = 'absolute inset-0 w-full h-full pointer-events-none overflow-visible',
}) => {
  const safeW = Math.max(12, width);
  const safeH = Math.max(12, height);
  const paint = resolveShapePaint({
    shapeType,
    styleMode,
    fillHex,
    fillOpacity,
    strokeHex,
    strokeWidth,
  });
  const primitives = buildShapePrimitives(shapeType, safeW, safeH, strokeWidth);

  return (
    <svg
      className={className}
      viewBox={`0 0 ${safeW} ${safeH}`}
      preserveAspectRatio="none"
    >
      {primitives.map((prim, idx) => {
        const common =
          prim.role === 'arrowhead'
            ? {
                fill: paint.arrowheadFill,
                stroke: 'none',
              }
            : prim.role === 'stroke_only'
              ? {
                  fill: 'none',
                  stroke: strokeHex,
                  strokeWidth: Math.max(1.5, strokeWidth),
                }
              : {
                  fill: paint.fill,
                  fillOpacity: paint.fillOpacity,
                  stroke: paint.stroke,
                  strokeWidth: paint.strokeWidth,
                  strokeLinejoin: 'round' as const,
                };

        if (prim.tag === 'rect') {
          return <rect key={idx} {...prim.attrs} {...common} />;
        }
        if (prim.tag === 'ellipse') {
          return <ellipse key={idx} {...prim.attrs} {...common} />;
        }
        if (prim.tag === 'polygon') {
          return <polygon key={idx} {...prim.attrs} {...common} />;
        }
        if (prim.tag === 'line') {
          return <line key={idx} {...prim.attrs} {...common} />;
        }
        return <path key={idx} {...prim.attrs} {...common} />;
      })}
    </svg>
  );
};

interface ShapeIconPreviewProps {
  shapeType: CreativeCanvasShapeType;
  className?: string;
}

export const ShapeIconPreview: React.FC<ShapeIconPreviewProps> = ({
  shapeType,
  className = 'w-4 h-4',
}) => {
  const primitives = buildShapePrimitives(shapeType, 24, 24, 1.8);
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {primitives.map((prim, idx) => {
        const common =
          prim.role === 'arrowhead'
            ? {
                fill: 'currentColor',
                stroke: 'none',
              }
            : prim.role === 'stroke_only'
              ? {
                  fill: 'none',
                  stroke: 'currentColor',
                  strokeWidth: 1.8,
                }
              : {
                  fill: 'currentColor',
                  fillOpacity: 0.14,
                  stroke: 'currentColor',
                  strokeWidth: 1.75,
                  strokeLinejoin: 'round' as const,
                };
        if (prim.tag === 'rect') {
          return <rect key={idx} {...prim.attrs} {...common} />;
        }
        if (prim.tag === 'ellipse') {
          return <ellipse key={idx} {...prim.attrs} {...common} />;
        }
        if (prim.tag === 'polygon') {
          return <polygon key={idx} {...prim.attrs} {...common} />;
        }
        if (prim.tag === 'line') {
          return <line key={idx} {...prim.attrs} {...common} />;
        }
        return <path key={idx} {...prim.attrs} {...common} />;
      })}
    </svg>
  );
};
