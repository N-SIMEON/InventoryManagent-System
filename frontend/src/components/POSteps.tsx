import { Card, Icon } from "./ui";

const PURCHASE_STEPS = ["Create", "Submit", "Receive", "Done"];
export const SALES_STEPS = ["Create", "Confirm", "Ship", "Done"];

// Which step is the user on now? (0 = Create ... 4 = everything finished)
const CURRENT: Record<string, number> = {
  NEW: 0, DRAFT: 1, SUBMITTED: 2, PARTIALLY_RECEIVED: 2, RECEIVED: 4,
  CONFIRMED: 2, SHIPPED: 4,
};

// The progress bar for a purchase order, with a "what is next" text.
// children = the buttons for the next action
export default function POSteps({ status, text, children, steps = PURCHASE_STEPS }: any) {
  const current = CURRENT[status];
  if (current === undefined) return null; // cancelled orders have no next step

  return (
    <Card className="p-5">
      <ol className="flex items-center">
        {steps.map((step: string, i: number) => {
          const done = i < current;
          const active = i === current;
          return (
            <li key={step} aria-current={active ? "step" : undefined} className={`flex items-center ${i > 0 ? "flex-1" : ""}`}>
              {i > 0 && <span className="flex-1 mx-2 sm:mx-3" style={{ height: 2, background: i <= current ? "var(--primary)" : "var(--border)" }} />}
              <span className="flex items-center gap-2">
                <span className="h-7 w-7 rounded-full flex items-center justify-center text-xs font-semibold shrink-0"
                  style={done
                    ? { background: "var(--primary)", color: "#fff" }
                    : active
                      ? { border: "2px solid var(--primary)", color: "var(--primary)" }
                      : { border: "2px solid var(--border)", color: "var(--text-faint)" }}>
                  {done ? <Icon.check /> : i + 1}
                </span>
                <span className="hidden sm:inline text-sm font-medium" style={{ color: done || active ? "var(--text)" : "var(--text-faint)" }}>{step}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-4 pt-4 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3" style={{ borderColor: "var(--border)" }}>
        <p className="text-sm"><b>{current === 4 ? "Finished:" : "Next:"}</b> {text}</p>
        {children && <div className="flex gap-2 flex-wrap shrink-0">{children}</div>}
      </div>
    </Card>
  );
}