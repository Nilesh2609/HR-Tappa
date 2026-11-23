"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PlacePicker } from "@/components/fields/PlacePicker";
import { useT } from "@/components/LanguageProvider";
import { errorMessage } from "@/lib/errors";

/**
 * "Change work place": opened from the place tag of a planned shift, for a shift planned at
 * the wrong place. Only the place moves; person, day and times stay (Nilesh 2026-11-23).
 */
export function ChangePlaceDialog({
  open,
  planId,
  placeId,
  places,
  who,
  when,
  onMoved,
  onClose,
}: {
  open: boolean;
  planId: Id<"plannedShifts">;
  placeId: Id<"locations">;
  places: { _id: Id<"locations">; name: string }[];
  who: string;
  when: string; // the day and times, as the plan dialog shows them
  onMoved: (placeId: Id<"locations">) => void;
  onClose: () => void;
}) {
  const t = useT();
  const changePlace = useMutation(api.rota.changePlace);
  const [chosen, setChosen] = useState<Id<"locations">>(placeId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onMove() {
    setSaving(true);
    setError(null);
    try {
      await changePlace({ id: planId, locationId: chosen });
      const place = places.find((p) => p._id === chosen)?.name ?? "";
      toast.success(t("Moved {who}'s shift to {place}", { who, place }));
      onMoved(chosen);
      onClose();
    } catch (err) {
      setError(t.message(errorMessage(err)));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent nested>
        <div className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t("Change work place")}</DialogTitle>
            <DialogDescription>
              {t("{who}, {when}. Only the place changes.", { who, when })}
            </DialogDescription>
          </DialogHeader>
          <PlacePicker
            label={t("Work place")}
            places={places}
            value={chosen}
            onChange={setChosen}
          />
          {error && (
            <p role="alert" className="text-sm text-brand">
              {error}
            </p>
          )}
          <DialogFooter>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="brand"
                className="order-1 h-11 px-5 text-base sm:order-2"
                disabled={saving || chosen === placeId}
                onClick={onMove}
              >
                {saving ? t("Saving…") : t("Move shift")}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="order-2 h-11 px-5 text-base sm:order-1"
                onClick={onClose}
              >
                {t("Cancel")}
              </Button>
            </div>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
