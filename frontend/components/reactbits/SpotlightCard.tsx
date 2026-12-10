"use client";

import React, { useRef, useState } from "react";

interface SpotlightCardProps extends React.PropsWithChildren {
  className?: string;
  spotlightColor?: string;
  variant?: "dark" | "surface";
}

export default function SpotlightCard({
  children,
  className = "",
  spotlightColor,
  variant = "dark",
}: SpotlightCardProps) {
  const divRef = useRef<HTMLDivElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [opacity, setOpacity] = useState(0);

  const handleMouseMove: React.MouseEventHandler<HTMLDivElement> = (e) => {
    if (!divRef.current || isFocused) return;
    const rect = divRef.current.getBoundingClientRect();
    setPosition({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  const resolvedSpotlight =
    spotlightColor ??
    (variant === "surface"
      ? "color-mix(in srgb, var(--color-rust) 9%, rgba(255, 255, 255, 0.25))"
      : "rgba(255, 255, 255, 0.08)");

  const baseClass =
    variant === "surface"
      ? "card rounded-2xl border bg-paper-2"
      : "rounded-2xl border border-white/[0.08] bg-[#0B0B0F] transition-colors duration-300 hover:border-white/[0.16]";

  return (
    <div
      ref={divRef}
      onMouseMove={handleMouseMove}
      onFocus={() => {
        setIsFocused(true);
        setOpacity(0.6);
      }}
      onBlur={() => {
        setIsFocused(false);
        setOpacity(0);
      }}
      onMouseEnter={() => setOpacity(0.85)}
      onMouseLeave={() => setOpacity(0)}
      className={`relative ${baseClass} ${className}`}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden">
        <div
          className="absolute inset-0 transition-opacity duration-500 ease-in-out"
          style={{
            opacity,
            background: `radial-gradient(520px circle at ${position.x}px ${position.y}px, ${resolvedSpotlight}, transparent 45%)`,
          }}
        />
      </div>
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
