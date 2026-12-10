"use client";

import { motion, type Transition } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";

interface BlurTextProps {
  text: string;
  delay?: number;
  className?: string;
  animateBy?: "words" | "letters";
  direction?: "top" | "bottom";
  stepDuration?: number;
}

export default function BlurText({
  text,
  delay = 70,
  className = "",
  animateBy = "words",
  direction = "bottom",
  stepDuration = 0.35,
}: BlurTextProps) {
  const elements = animateBy === "words" ? text.split(" ") : text.split("");
  const [inView, setInView] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.unobserve(el);
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const defaultFrom = useMemo(
    () =>
      direction === "top"
        ? { filter: "blur(10px)", opacity: 0, y: -24 }
        : { filter: "blur(10px)", opacity: 0, y: 24 },
    [direction]
  );

  const defaultTo = useMemo(
    () => [
      { filter: "blur(4px)", opacity: 0.55, y: direction === "top" ? 4 : -4 },
      { filter: "blur(0px)", opacity: 1, y: 0 },
    ],
    [direction]
  );

  return (
    <p ref={ref} className={`flex flex-wrap ${className}`}>
      {elements.map((segment, index) => {
        const spanTransition: Transition = {
          duration: stepDuration * 2,
          times: [0, 0.5, 1],
          delay: (index * delay) / 1000,
          ease: [0.16, 1, 0.3, 1],
        };

        return (
          <motion.span
            key={index}
            initial={defaultFrom}
            animate={
              inView
                ? {
                    filter: [defaultFrom.filter, defaultTo[0].filter, defaultTo[1].filter],
                    opacity: [defaultFrom.opacity, defaultTo[0].opacity, defaultTo[1].opacity],
                    y: [defaultFrom.y, defaultTo[0].y, defaultTo[1].y],
                  }
                : defaultFrom
            }
            transition={spanTransition}
            style={{ display: "inline-block", willChange: "transform, filter, opacity" }}
          >
            {segment === " " ? "\u00A0" : segment}
            {animateBy === "words" && index < elements.length - 1 && "\u00A0"}
          </motion.span>
        );
      })}
    </p>
  );
}
