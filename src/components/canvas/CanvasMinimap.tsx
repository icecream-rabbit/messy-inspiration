import React, { useMemo, useRef } from 'react';
import { Map as MapIcon, Minus } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import {
  CreativeCanvasConnection,
  CreativeCanvasElement,
  CreativeCanvasStroke,
  CreativeCanvasViewport,
} from '../../types/models';

interface CanvasMinimapProps {
  elements: CreativeCanvasElement[];
  strokes: CreativeCanvasStroke[];
  connections: CreativeCanvasConnection[];
  viewport: CreativeCanvasViewport;
  stageSize: { width: number; height: number };
  collapsed: boolean;
  onToggleCollapse: () => void;
  onPanToWorldPoint: (worldX: number, worldY: number) => void;
}

export const CanvasMinimap: React.FC<CanvasMinimapProps> = ({
  elements,
  strokes,
  connections,
  viewport,
  stageSize,
  collapsed,
  onToggleCollapse,
  onPanToWorldPoint,
}) => {
  const { t } = useI18n();
  const c = t.creativeCanvas;
  const svgRef = useRef<SVGSVGElement>(null);
  const draggingRef = useRef(false);

  const viewWorldWidth = stageSize.width / Math.max(0.15, viewport.zoom);
  const viewWorldHeight = stageSize.height / Math.max(0.15, viewport.zoom);
  const viewWorldX = -viewport.x / Math.max(0.15, viewport.zoom);
  const viewWorldY = -viewport.y / Math.max(0.15, viewport.zoom);

  const worldBounds = useMemo(() => {
    let minX = viewWorldX;
    let minY = viewWorldY;
    let maxX = viewWorldX + viewWorldWidth;
    let maxY = viewWorldY + viewWorldHeight;

    elements.forEach((el) => {
      minX = Math.min(minX, el.x);
      minY = Math.min(minY, el.y);
      maxX = Math.max(maxX, el.x + el.width);
      maxY = Math.max(maxY, el.y + el.height);
    });

    strokes.forEach((st) => {
      st.points.forEach((pt) => {
        minX = Math.min(minX, pt.x);
        minY = Math.min(minY, pt.y);
        maxX = Math.max(maxX, pt.x);
        maxY = Math.max(maxY, pt.y);
      });
    });

    connections.forEach((cn) => {
      minX = Math.min(minX, cn.startPoint.x, cn.endPoint.x);
      minY = Math.min(minY, cn.startPoint.y, cn.endPoint.y);
      maxX = Math.max(maxX, cn.startPoint.x, cn.endPoint.x);
      maxY = Math.max(maxY, cn.startPoint.y, cn.endPoint.y);
    });

    const pad = 160;
    const width = Math.max(400, maxX - minX + pad * 2);
    const height = Math.max(280, maxY - minY + pad * 2);
    return {
      x: minX - pad,
      y: minY - pad,
      width,
      height,
    };
  }, [
    elements,
    strokes,
    connections,
    viewWorldX,
    viewWorldY,
    viewWorldWidth,
    viewWorldHeight,
  ]);

  const strokeBoxes = useMemo(() => {
    return strokes
      .filter((st) => st.points.length > 0)
      .map((st) => {
        let sx1 = Infinity;
        let sy1 = Infinity;
        let sx2 = -Infinity;
        let sy2 = -Infinity;
        for (const pt of st.points) {
          if (pt.x < sx1) sx1 = pt.x;
          if (pt.y < sy1) sy1 = pt.y;
          if (pt.x > sx2) sx2 = pt.x;
          if (pt.y > sy2) sy2 = pt.y;
        }
        return {
          id: st.id,
          color: st.color,
          x: sx1,
          y: sy1,
          w: Math.max(8, sx2 - sx1),
          h: Math.max(8, sy2 - sy1),
        };
      });
  }, [strokes]);

  const navigateFromClient = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const targetX = worldBounds.x + rx * worldBounds.width;
    const targetY = worldBounds.y + ry * worldBounds.height;
    onPanToWorldPoint(targetX, targetY);
  };

  if (collapsed) {
    return (
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onToggleCollapse}
        title={c.minimapShow}
        aria-label={c.minimapShow}
        className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#FAF9F5]/95 dark:bg-[#232421]/95 border border-[#1E1F1C]/15 dark:border-white/15 shadow-md text-[11px] font-medium text-[#1E1F1C] dark:text-[#ECEAE4] hover:bg-white dark:hover:bg-[#2A2C29] cursor-pointer backdrop-blur-sm"
      >
        <MapIcon className="w-3.5 h-3.5 text-[#2F5E4E] dark:text-[#78C4A8]" />
        <span className="hidden sm:inline">{c.minimapTitle}</span>
      </button>
    );
  }

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="rounded-xl bg-[#FAF9F5]/95 dark:bg-[#232421]/95 border border-[#1E1F1C]/15 dark:border-white/15 shadow-lg backdrop-blur-sm overflow-hidden w-[136px] sm:w-[174px]"
    >
      <div className="flex items-center justify-between px-2 py-1 border-b border-[#1E1F1C]/10 dark:border-white/10 text-[10px] font-medium text-[#5D5B55] dark:text-[#A8A49B]">
        <span className="flex items-center gap-1 truncate">
          <MapIcon className="w-3 h-3 text-[#2F5E4E] dark:text-[#78C4A8] shrink-0" />
          <span className="truncate">{c.minimapTitle}</span>
        </span>
        <button
          type="button"
          onClick={onToggleCollapse}
          title={c.minimapHide}
          aria-label={c.minimapHide}
          className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
        >
          <Minus className="w-3 h-3" />
        </button>
      </div>

      <svg
        ref={svgRef}
        viewBox={`${worldBounds.x} ${worldBounds.y} ${worldBounds.width} ${worldBounds.height}`}
        preserveAspectRatio="none"
        className="block w-full h-[84px] sm:h-[108px] cursor-crosshair touch-none bg-[#EFECE5]/60 dark:bg-[#171816]/80"
        onPointerDown={(e) => {
          e.stopPropagation();
          draggingRef.current = true;
          navigateFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          e.stopPropagation();
          navigateFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerLeave={() => {
          draggingRef.current = false;
        }}
      >
        {elements.map((el) => (
          <rect
            key={el.id}
            x={el.x}
            y={el.y}
            width={Math.max(12, el.width)}
            height={Math.max(12, el.height)}
            rx={el.kind === 'frame' ? 4 : 2}
            fill={
              el.kind === 'frame'
                ? 'rgba(47, 94, 78, 0.08)'
                : el.kind === 'sticky_note'
                  ? el.backgroundColor || '#FFF2C6'
                  : el.kind === 'image'
                    ? '#88B49F'
                    : '#9D9A93'
            }
            stroke={el.kind === 'frame' ? '#2F5E4E' : '#1E1F1C'}
            strokeOpacity={0.35}
            strokeWidth={Math.max(2, worldBounds.width * 0.004)}
          />
        ))}

        {strokeBoxes.map((sb) => (
          <rect
            key={sb.id}
            x={sb.x}
            y={sb.y}
            width={sb.w}
            height={sb.h}
            fill={sb.color}
            fillOpacity={0.45}
          />
        ))}

        <rect
          x={viewWorldX}
          y={viewWorldY}
          width={Math.max(20, viewWorldWidth)}
          height={Math.max(20, viewWorldHeight)}
          fill="rgba(47, 94, 78, 0.14)"
          stroke="#2F5E4E"
          strokeWidth={Math.max(4, worldBounds.width * 0.01)}
        />
      </svg>
    </div>
  );
};
