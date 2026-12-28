"use client";

import { motion, MotionConfig, type HTMLMotionProps } from "framer-motion";
import {
  fadeIn,
  fadeInUp,
  fadeInDown,
  fadeInLeft,
  fadeInRight,
} from "@/lib/animations/variants";
import type { ReactNode } from "react";

const directionMap = {
  none: fadeIn,
  up: fadeInUp,
  down: fadeInDown,
  left: fadeInLeft,
  right: fadeInRight,
} as const;

interface FadeInProps extends Omit<HTMLMotionProps<"div">, "children"> {
  children: ReactNode;
  direction?: keyof typeof directionMap;
  delay?: number;
  duration?: number;
  className?: string;
}

// The server cannot know the visitor's motion setting, so the markup must not
// depend on it. "user" makes movement jump to its end state in the browser.
export function FadeIn({
  children,
  direction = "up",
  delay = 0,
  duration,
  className,
  ...props
}: FadeInProps) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        variants={directionMap[direction]}
        initial="initial"
        animate="animate"
        exit="exit"
        transition={
          duration || delay
            ? { delay, duration: duration ?? undefined }
            : undefined
        }
        className={className}
        {...props}
      >
        {children}
      </motion.div>
    </MotionConfig>
  );
}
