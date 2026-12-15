import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "framer-motion";
import { CircleCheck, X } from "lucide-react";
import { Button, cn } from "./ui";

type PanelProps = {
  title: string;
  description?: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  side?: "left" | "right";
  className?: string;
  hideTitle?: boolean;
  returnFocus?: HTMLElement | null;
};
export function Dialog({
  title,
  description,
  open,
  onClose,
  children,
  side,
  className,
  hideTitle,
  returnFocus,
}: PanelProps) {
  const beforeOpen = useRef<HTMLElement | null>(null);
  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="overlay fixed inset-0 z-40 bg-[#061c36]/45 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            beforeOpen.current = document.activeElement as HTMLElement | null;
            const preferred = (
              event.target as HTMLElement
            ).querySelector<HTMLElement>("[data-initial-focus]");
            if (preferred) {
              event.preventDefault();
              preferred.focus();
            }
          }}
          onCloseAutoFocus={(e) => {
            const node = returnFocus ?? beforeOpen.current;
            if (node?.isConnected && !node.matches(":disabled")) {
              e.preventDefault();
              node.focus();
            }
          }}
          className={cn(
            "panel fixed z-50 flex max-h-[90dvh] flex-col overflow-y-auto bg-white p-6 shadow-xl",
            side
              ? "inset-y-0 max-h-none w-[min(92vw,420px)]"
              : "top-[50%] left-[50%] w-[min(92vw,470px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl",
            side === "left" ? "left-0" : side === "right" ? "right-0" : "",
            className,
          )}
          data-side={side}
        >
          <DialogPrimitive.Title
            className={
              hideTitle
                ? "sr-only"
                : "pr-10 text-xl font-semibold tracking-tight"
            }
          >
            {title}
          </DialogPrimitive.Title>
          {description && (
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {description}
            </p>
          )}
          <DialogPrimitive.Close asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close"
              className={cn(
                "absolute top-3 right-3",
                hideTitle && "text-white hover:bg-white/10 hover:text-white",
              )}
            >
              <X size={20} />
            </Button>
          </DialogPrimitive.Close>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
export function Drawer(props: PanelProps) {
  return <Dialog {...props} side={props.side ?? "right"} />;
}
export function ConfirmDialog({
  onConfirm,
  confirmLabel,
  ...props
}: Omit<PanelProps, "children"> & {
  onConfirm: () => void;
  confirmLabel: string;
}) {
  return (
    <Dialog {...props}>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={props.onClose}>
          Cancel
        </Button>
        <Button
          onClick={() => {
            onConfirm();
            props.onClose();
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <ToastContext.Provider value={(message) => setToast({ message })}>
      {children}
      <div
        className="fixed right-4 bottom-5 z-[70] max-w-[calc(100vw-2rem)]"
        role="status"
      >
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-3 rounded-xl bg-navy py-2 pr-2 pl-4 text-sm text-white shadow-xl"
            >
              <CircleCheck className="shrink-0 text-teal-300" size={18} />
              {toast.message}
              <Button
                aria-label="Dismiss notification"
                size="icon"
                variant="ghost"
                className="text-white hover:bg-white/10 hover:text-white"
                onClick={() => setToast(null)}
              >
                <X size={17} />
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
