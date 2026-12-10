"use client";

import { useEffect, useRef } from "react";

interface SquaresProps {
  direction?: "right" | "left" | "up" | "down" | "diagonal";
  speed?: number;
  borderColor?: string;
  squareSize?: number;
  hoverFillColor?: string;
  className?: string;
}

export default function Squares({
  direction = "diagonal",
  speed = 0.25,
  borderColor = "rgba(255, 255, 255, 0.05)",
  squareSize = 44,
  hoverFillColor = "rgba(255, 255, 255, 0.04)",
  className = "",
}: SquaresProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const requestRef = useRef<number | null>(null);
  const gridOffset = useRef({ x: 0, y: 0 });
  const hoveredSquare = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resizeCanvas = () => {
      canvas.width = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
    };

    window.addEventListener("resize", resizeCanvas);
    resizeCanvas();

    const drawGrid = () => {
      const isLight = document.documentElement.dataset.theme === "light";
      const lineStroke = isLight ? "rgba(9, 9, 11, 0.06)" : borderColor;
      const hoverFill = isLight ? "rgba(9, 9, 11, 0.045)" : hoverFillColor;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const startX = Math.floor(gridOffset.current.x / squareSize) * squareSize;
      const startY = Math.floor(gridOffset.current.y / squareSize) * squareSize;

      for (let x = startX; x < canvas.width + squareSize; x += squareSize) {
        for (let y = startY; y < canvas.height + squareSize; y += squareSize) {
          const squareX = x - (gridOffset.current.x % squareSize);
          const squareY = y - (gridOffset.current.y % squareSize);

          if (
            hoveredSquare.current &&
            Math.floor((x - startX) / squareSize) === hoveredSquare.current.x &&
            Math.floor((y - startY) / squareSize) === hoveredSquare.current.y
          ) {
            ctx.fillStyle = hoverFill;
            ctx.fillRect(squareX, squareY, squareSize, squareSize);
          }

          ctx.strokeStyle = lineStroke;
          ctx.lineWidth = 1;
          ctx.strokeRect(squareX, squareY, squareSize, squareSize);
        }
      }
    };

    const updateAnimation = () => {
      const s = Math.max(speed, 0.05);
      if (direction === "right") gridOffset.current.x = (gridOffset.current.x - s + squareSize) % squareSize;
      else if (direction === "left") gridOffset.current.x = (gridOffset.current.x + s + squareSize) % squareSize;
      else if (direction === "up") gridOffset.current.y = (gridOffset.current.y + s + squareSize) % squareSize;
      else if (direction === "down") gridOffset.current.y = (gridOffset.current.y - s + squareSize) % squareSize;
      else {
        gridOffset.current.x = (gridOffset.current.x - s + squareSize) % squareSize;
        gridOffset.current.y = (gridOffset.current.y - s + squareSize) % squareSize;
      }

      drawGrid();
      requestRef.current = requestAnimationFrame(updateAnimation);
    };

    const handleMouseMove = (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const mouseX = event.clientX - rect.left;
      const mouseY = event.clientY - rect.top;
      const startX = Math.floor(gridOffset.current.x / squareSize) * squareSize;
      const startY = Math.floor(gridOffset.current.y / squareSize) * squareSize;

      hoveredSquare.current = {
        x: Math.floor((mouseX + (gridOffset.current.x % squareSize) - startX) / squareSize),
        y: Math.floor((mouseY + (gridOffset.current.y % squareSize) - startY) / squareSize),
      };
    };

    const handleMouseLeave = () => {
      hoveredSquare.current = null;
    };

    canvas.addEventListener("mousemove", handleMouseMove);
    canvas.addEventListener("mouseleave", handleMouseLeave);
    requestRef.current = requestAnimationFrame(updateAnimation);

    return () => {
      window.removeEventListener("resize", resizeCanvas);
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      canvas.removeEventListener("mousemove", handleMouseMove);
      canvas.removeEventListener("mouseleave", handleMouseLeave);
    };
  }, [direction, speed, borderColor, hoverFillColor, squareSize]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        maskImage: "radial-gradient(ellipse 75% 75% at 50% 50%, #000 30%, transparent 100%)",
        WebkitMaskImage: "radial-gradient(ellipse 75% 75% at 50% 50%, #000 30%, transparent 100%)",
      }}
      className={`w-full h-full block border-none ${className}`}
    />
  );
}
