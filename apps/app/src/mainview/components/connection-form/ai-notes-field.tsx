import { MAX_AI_NOTES } from "@conch/core/client";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface AiNotesFieldProps {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
}

export const AiNotesField = ({ value, onChange }: AiNotesFieldProps) => (
  <div className="grid gap-1.5">
    <Label htmlFor="conn-ai-notes">Notes for the AI</Label>
    <Textarea
      aria-describedby="conn-ai-notes-help"
      className="min-h-20 resize-y text-xs"
      id="conn-ai-notes"
      maxLength={MAX_AI_NOTES}
      onChange={onChange}
      placeholder={
        "revenue = paid orders, refunds excluded\norders.status: 1 new, 2 paid, 3 shipped"
      }
      value={value}
    />
    <p className="text-xs text-muted-foreground" id="conn-ai-notes-help">
      Sent with every question about this database.
    </p>
  </div>
);
