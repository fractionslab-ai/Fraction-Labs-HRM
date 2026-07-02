"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

const FRAME_W = 320;
const FRAME_H = 140;

/**
 * Lightweight, dependency-free logo cropper. The image is positioned behind a
 * fixed frame; the user pans (drag) and zooms (slider), then the framed region
 * is exported as a trimmed PNG.
 */
export function LogoCropper({
  src,
  open,
  onCancel,
  onApply,
}: {
  src: string;
  open: boolean;
  onCancel: () => void;
  onApply: (blob: Blob) => Promise<void> | void;
}) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  const [baseScale, setBaseScale] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [applying, setApplying] = useState(false);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  // Load the image and fit it to "cover" the frame.
  useEffect(() => {
    if (!open) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgRef.current = img;
      const cover = Math.max(FRAME_W / img.naturalWidth, FRAME_H / img.naturalHeight);
      setNatural({ w: img.naturalWidth, h: img.naturalHeight });
      setBaseScale(cover);
      setZoom(1);
      setOffset({
        x: (FRAME_W - img.naturalWidth * cover) / 2,
        y: (FRAME_H - img.naturalHeight * cover) / 2,
      });
    };
    img.src = src;
  }, [src, open]);

  const scale = baseScale * zoom;
  const drawW = natural.w * scale;
  const drawH = natural.h * scale;

  function clamp(x: number, y: number) {
    const minX = Math.min(0, FRAME_W - drawW);
    const minY = Math.min(0, FRAME_H - drawH);
    return {
      x: Math.max(minX, Math.min(0, x)),
      y: Math.max(minY, Math.min(0, y)),
    };
  }

  function onPointerDown(event: React.PointerEvent) {
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
  }
  function onPointerMove(event: React.PointerEvent) {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.x;
    const dy = event.clientY - drag.current.y;
    setOffset(clamp(drag.current.ox + dx, drag.current.oy + dy));
  }
  function onPointerUp() {
    drag.current = null;
  }

  function onZoom(value: number) {
    // Zoom around the frame center to keep it intuitive.
    const prev = baseScale * zoom;
    const next = baseScale * value;
    const cx = FRAME_W / 2;
    const cy = FRAME_H / 2;
    const nx = cx - ((cx - offset.x) / prev) * next;
    const ny = cy - ((cy - offset.y) / prev) * next;
    setZoom(value);
    setOffset(clamp(nx, ny));
  }

  async function apply() {
    if (!imgRef.current) return;
    setApplying(true);
    try {
      const q = 3; // export at higher resolution for crisp logos
      const canvas = document.createElement("canvas");
      canvas.width = FRAME_W * q;
      canvas.height = FRAME_H * q;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(imgRef.current, offset.x * q, offset.y * q, drawW * q, drawH * q);
      const blob: Blob | null = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (blob) await onApply(blob);
    } finally {
      setApplying(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Crop logo</DialogTitle>
          <DialogDescription>Drag to position and zoom to fit the frame.</DialogDescription>
        </DialogHeader>

        <div className="grid place-items-center">
          <div
            className="relative overflow-hidden rounded-xl border bg-[repeating-conic-gradient(#0001_0_25%,transparent_0_50%)] [background-size:16px_16px]"
            style={{ width: FRAME_W, height: FRAME_H, touchAction: "none" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt="Crop source"
              draggable={false}
              className="pointer-events-none absolute left-0 top-0 max-w-none select-none"
              style={{
                width: drawW,
                height: drawH,
                transform: `translate(${offset.x}px, ${offset.y}px)`,
              }}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="crop-zoom">Zoom</Label>
          <input
            id="crop-zoom"
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={zoom}
            onChange={(e) => onZoom(Number(e.target.value))}
            className="w-full"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onCancel} disabled={applying}>
            Cancel
          </Button>
          <Button onClick={apply} disabled={applying}>
            {applying && <Loader2 className="size-4 animate-spin" />}
            Apply crop
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
