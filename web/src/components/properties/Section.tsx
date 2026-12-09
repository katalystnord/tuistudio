// A collapsible section of the property panel.

import { useState } from 'react';
import { ChevronRight, ChevronDown } from 'lucide-react';

// Collapsible Section Component
export function Section({
  title,
  defaultOpen = true,
  children,
  action,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="border-b border-border/30">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-accent/30 transition-colors"
      >
        <div className="flex items-center gap-1">
          {isOpen ? (
            <ChevronDown className="w-2.5 h-2.5 text-muted-foreground" />
          ) : (
            <ChevronRight className="w-2.5 h-2.5 text-muted-foreground" />
          )}
          <span className="text-[11px] font-semibold">{title}</span>
        </div>
        {action}
      </button>
      {isOpen && <div className="px-3 py-2 space-y-2">{children}</div>}
    </div>
  );
}
