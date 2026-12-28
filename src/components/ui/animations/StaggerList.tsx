"use client";

import { motion, MotionConfig } from "framer-motion";
import { staggerContainer, staggerItem } from "@/lib/animations/variants";
import { Children, useMemo, type ReactNode } from "react";

interface StaggerListProps {
  children: ReactNode;
  stagger?: number;
  className?: string;
  as?: "div" | "ul" | "ol";
}

// The server cannot know the visitor's motion setting, so the markup must not
// depend on it. "user" makes movement jump to its end state in the browser.
export function StaggerList({
  children,
  stagger = 0.08,
  className,
  as: Tag = "div",
}: StaggerListProps) {
  const MotionTag = useMemo(() => motion.create(Tag), [Tag]);

  return (
    <MotionConfig reducedMotion="user">
      <MotionTag
        variants={staggerContainer(stagger)}
        initial="initial"
        animate="animate"
        className={className}
      >
        {Children.map(children, (child) =>
          child ? (
            <motion.div variants={staggerItem}>{child}</motion.div>
          ) : null,
        )}
      </MotionTag>
    </MotionConfig>
  );
}
