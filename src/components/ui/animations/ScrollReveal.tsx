"use client";

import { motion, MotionConfig, type HTMLMotionProps } from "framer-motion";
import { fadeInUp } from "@/lib/animations/variants";
import type { ReactNode } from "react";

interface ScrollRevealProps extends Omit<HTMLMotionProps<"div">, "children"> {
  children: ReactNode;
  className?: string;
  delay?: number;
  once?: boolean;
  margin?: string;
}

// The server cannot know the visitor's motion setting, so the markup must not
// depend on it. "user" makes movement jump to its end state in the browser.
export function ScrollReveal({
  children,
  className,
  delay = 0,
  once = true,
  margin = "-50px",
  ...props
}: ScrollRevealProps) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        variants={fadeInUp}
        initial="initial"
        whileInView="animate"
        viewport={{ once, margin }}
        transition={delay ? { delay } : undefined}
        className={className}
        {...props}
      >
        {children}
      </motion.div>
    </MotionConfig>
  );
}
