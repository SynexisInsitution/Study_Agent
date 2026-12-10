"use client";

import React from "react";

export default function ShinyText({
  text,
  className = "",
  speed = 4,
}: {
  text: string;
  className?: string;
  speed?: number;
}) {
  return (
    <span
      className={`rb-shiny inline-block bg-clip-text text-transparent ${className}`}
      style={{
        backgroundSize: "200% 100%",
        WebkitBackgroundClip: "text",
        animation: `rb-shine ${speed}s linear infinite`,
      }}
    >
      {text}
    </span>
  );
}
