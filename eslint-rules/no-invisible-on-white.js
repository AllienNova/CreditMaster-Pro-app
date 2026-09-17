/**
 * Custom ESLint rule — an element may not paint white text on an opaque white
 * background, and a hover may not be a no-op against its own base colour.
 *
 * WHY THIS EXISTS. Commit `b908b9c` ("resolve all TypeScript errors and fix
 * failing test suites") ran a dark-mode migration across the app that rewrote
 * Tailwind opacity modifiers away:
 *
 *   -  text-white bg-white/20 backdrop-blur-sm ... hover:bg-white/30
 *   +  text-white bg-white     backdrop-blur-sm ... hover:bg-white dark:bg-slate-800/35
 *
 * `bg-white/20` is a translucent overlay on a coloured card; `bg-white` is an
 * opaque white block. With the card's inherited `text-white`, the label paints
 * white on white. The buttons stayed in the DOM, stayed clickable, and
 * rendered as blank rectangles.
 *
 * It reached 21 elements before anyone noticed, including the primary calls to
 * action on the marketing landing page and the pricing page, and the
 * Collapse/Refresh controls on eight dashboard cards. No test caught it:
 * every one of them asserts on text content, which was present the whole time.
 * A green suite cannot see a contrast bug, so the check belongs here.
 *
 * WHAT IT CHECKS, on a single className string literal or template:
 *
 *   1. `bg-white` together with `text-white` — invisible by construction.
 *   2. `hover:bg-white` together with `bg-white` — a hover that changes
 *      nothing, which is the fingerprint the migration left behind. It is
 *      reported because it is almost always the surviving half of case 1 on an
 *      element whose white text is inherited from a parent, which this rule
 *      cannot see.
 *
 * Only exact, unmodified tokens count. `bg-white/20`, `dark:bg-white` and
 * `md:bg-white` are all deliberate and are not flagged.
 *
 * Severity is `error`: unlike the money-field rule there is no legacy surface
 * to grandfather — the repo is at zero after the 2026-09-17 repair, and every
 * future occurrence is a regression.
 */

/** Tokens that make an element's own text white. */
const TEXT_WHITE = "text-white";
/** An opaque white surface. Any `/opacity` suffix makes it translucent. */
const BG_WHITE = "bg-white";
const HOVER_BG_WHITE = "hover:bg-white";

/** @type {import('eslint').Rule.RuleModule} */
module.exports = {
  meta: {
    type: "problem",
    docs: {
      description:
        "forbid white text on an opaque white background, and no-op hover:bg-white",
      recommended: false,
    },
    schema: [],
    messages: {
      invisible:
        "`bg-white` with `text-white` paints the label white on white — the element renders blank but stays clickable. " +
        "Use a translucent overlay (`bg-white/20`) on a coloured card, or give the element an explicit dark text colour.",
      noopHover:
        "`hover:bg-white` on an element that is already `bg-white` is a hover that changes nothing. " +
        "This is the fingerprint of the b908b9c opacity-stripping migration; the original was `bg-white/20 hover:bg-white/30`.",
    },
  },

  create(context) {
    /** Reports against the node holding the class string. */
    function check(node, classString) {
      const tokens = new Set(
        String(classString)
          .split(/\s+/)
          .filter(Boolean),
      );
      if (!tokens.has(BG_WHITE)) return;
      if (tokens.has(TEXT_WHITE)) {
        context.report({ node, messageId: "invisible" });
        return;
      }
      if (tokens.has(HOVER_BG_WHITE)) {
        context.report({ node, messageId: "noopHover" });
      }
    }

    /**
     * Pulls the static parts out of a className value. A template literal's
     * expressions are skipped — their content is unknowable here, and the
     * static chunks around them are where these tokens actually live.
     */
    function readClassValue(valueNode) {
      if (!valueNode) return null;
      if (valueNode.type === "Literal" && typeof valueNode.value === "string") {
        return valueNode.value;
      }
      if (valueNode.type === "JSXExpressionContainer") {
        return readClassValue(valueNode.expression);
      }
      if (valueNode.type === "TemplateLiteral") {
        return valueNode.quasis.map((q) => q.value.cooked ?? "").join(" ");
      }
      return null;
    }

    return {
      JSXAttribute(node) {
        if (node.name?.name !== "className") return;
        const value = readClassValue(node.value);
        if (value !== null) check(node, value);
      },
    };
  },
};
