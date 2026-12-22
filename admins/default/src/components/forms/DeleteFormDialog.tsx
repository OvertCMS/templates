import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { formsApi } from "@/api/endpoints";
import type { Form } from "@/api/types";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useRetained } from "@/components/forms/use-retained";
import { formsKey } from "@/lib/forms";

export function DeleteFormDialog({
  form,
  siteSlug,
  onClose,
  onDeleted,
}: {
  form: Form | null;
  siteSlug: string;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (target: Form) => formsApi.delete(siteSlug, target.id),
    onSuccess: (_res, target) => {
      toast.success(`Deleted ${target.name}`);
      void queryClient.invalidateQueries({ queryKey: formsKey(siteSlug) });
      mutation.reset();
      onClose();
      onDeleted?.();
    },
  });
  const shown = useRetained(form);
  const total = shown?.submissionCounts?.total ?? 0;

  return (
    <AlertDialog
      open={Boolean(form)}
      onOpenChange={(open) => {
        if (open || mutation.isPending) return;
        mutation.reset();
        onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{shown?.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            {total > 0
              ? `This permanently deletes the form and its ${total.toLocaleString()} ${total === 1 ? "submission" : "submissions"}. Export them first if you need a copy.`
              : "This permanently deletes the form."}{" "}
            Any page still sending to it will get an error.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <FormErrorBanner error={mutation.error} title="Unable to delete form" />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={mutation.isPending}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            loading={mutation.isPending}
            onClick={() => form && mutation.mutate(form)}
          >
            {!mutation.isPending ? <Trash2 /> : null}
            Delete Form
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
