import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Plus, RotateCw, Save } from "lucide-react";
import { toast } from "sonner";
import { formsApi } from "@/api/endpoints";
import type { Form, FormStatus } from "@/api/types";
import { FormErrorBanner } from "@/components/FormErrorBanner";
import { FormFieldHints } from "@/components/forms/FormFieldHints";
import { FormIntegration } from "@/components/forms/FormIntegration";
import { FormProtectionFields } from "@/components/forms/FormProtectionFields";
import { FORM_STATUS_META } from "@/components/forms/FormStatusBadge";
import { UnsavedChangesHint } from "@/components/patterns";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsCount, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/lib/errors";
import {
  FORM_LIMITS,
  buildCreateInput,
  buildUpdateInput,
  formToDraft,
  formsKey,
  isFormVersionConflict,
  tabForError,
  validateDraft,
  type FormDraft,
  type FormDraftErrors,
  type FormEditorTab,
} from "@/lib/forms";
import { slugifyText } from "@/lib/utils";

interface FormEditorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  siteSlug: string;
  /** Form to edit; omit to create one. */
  form?: Form | null;
  initialTab?: FormEditorTab;
  /** Without permission to manage forms, only the integration snippets are shown. */
  canManage: boolean;
  onSaved?: (form: Form) => void;
}

/** Create or edit a form. The body mounts per opening, so each one starts from fresh values. */
export function FormEditorSheet(props: FormEditorSheetProps) {
  const guard = useRef<() => boolean>(() => true);
  return (
    <Sheet
      open={props.open}
      onOpenChange={(next) => {
        if (next || guard.current()) props.onOpenChange(next);
      }}
    >
      <SheetContent className="sm:max-w-2xl">
        <FormEditorBody {...props} guard={guard} />
      </SheetContent>
    </Sheet>
  );
}

function FormEditorBody({
  onOpenChange,
  siteSlug,
  form: initialForm,
  initialTab = "basics",
  canManage,
  onSaved,
  guard,
}: FormEditorSheetProps & { guard: React.RefObject<() => boolean> }) {
  const queryClient = useQueryClient();
  // The version being edited. A background refetch must not swap it under someone's changes.
  const [form, setForm] = useState<Form | null>(initialForm ?? null);
  const [draft, setDraft] = useState<FormDraft>(() => formToDraft(initialForm));
  const [slugTouched, setSlugTouched] = useState(Boolean(initialForm));
  const [tab, setTab] = useState<FormEditorTab>(canManage ? initialTab : "integration");
  const [errors, setErrors] = useState<FormDraftErrors>({});
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [reloading, setReloading] = useState(false);

  // Tabs share one scroll area, so each one starts at its top.
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [tab]);
  // After a failed check, put the cursor in the first field that needs attention.
  const [failedChecks, setFailedChecks] = useState(0);
  useEffect(() => {
    if (failedChecks > 0) bodyRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [failedChecks]);

  const [pristineCreate] = useState(() => JSON.stringify(buildCreateInput(formToDraft())));
  const patch = form ? buildUpdateInput(form, draft) : null;
  const dirty = canManage && (form ? patch !== null : JSON.stringify(buildCreateInput(draft)) !== pristineCreate);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!form) return (await formsApi.create(siteSlug, buildCreateInput(draft))).form;
      // By id, so the request still finds the form when its slug is what changes.
      return (await formsApi.update(siteSlug, form.id, patch ?? {})).form;
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: formsKey(siteSlug) });
      void queryClient.invalidateQueries({ queryKey: ["form-submissions", siteSlug] });
      onSaved?.(saved);
      if (form) {
        toast.success("Form saved");
        onOpenChange(false);
        return;
      }
      toast.success(`Created ${saved.name}`);
      setForm(saved);
      setDraft(formToDraft(saved));
      setSlugTouched(true);
      setTab("integration");
    },
  });

  guard.current = () => {
    if (saveMutation.isPending) return false;
    if (!dirty) return true;
    setConfirmDiscard(true);
    return false;
  };

  const change = (changes: Partial<FormDraft>) => {
    const next = { ...draft, ...changes };
    setDraft(next);
    // Once a save has flagged problems, clear each one as it is fixed.
    if (Object.keys(errors).length > 0) setErrors(validateDraft(next, form));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dirty || saveMutation.isPending) return;
    const found = validateDraft(draft, form);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      setTab(tabForError(first));
      setFailedChecks((n) => n + 1);
      return;
    }
    saveMutation.mutate();
  };

  const reloadLatest = async () => {
    if (!form) return;
    setReloading(true);
    try {
      const latest = (await formsApi.get(siteSlug, form.id)).form;
      setForm(latest);
      setDraft(formToDraft(latest));
      setErrors({});
      saveMutation.reset();
      void queryClient.invalidateQueries({ queryKey: formsKey(siteSlug) });
    } catch (err) {
      toast.error(errorMessage(err, "Unable to load the latest version"));
    } finally {
      setReloading(false);
    }
  };

  const conflict = isFormVersionConflict(saveMutation.error);
  const tabHasError = (t: FormEditorTab) => Object.keys(errors).some((k) => tabForError(k) === t);
  const errorDot = (t: FormEditorTab) =>
    tabHasError(t) ? <span className="h-1.5 w-1.5 rounded-full bg-destructive" role="img" aria-label="Has errors" /> : null;

  return (
    <>
      <form onSubmit={handleSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
        <SheetHeader>
          <SheetTitle>{!canManage ? "Integration" : form ? "Form settings" : "New form"}</SheetTitle>
          <SheetDescription className="truncate">
            {form ? form.name : "Collect submissions from any website or app."}
          </SheetDescription>
        </SheetHeader>

        {/* `relative` keeps the hidden inputs Radix adds for selects and checkboxes inside the scroll area. */}
        <SheetBody ref={bodyRef} className="relative">
          {canManage ? (
            <Tabs value={tab} onValueChange={(v) => setTab(v as FormEditorTab)}>
              <div className="sticky -top-6 z-10 -mx-6 -mt-6 bg-popover px-6 pb-3 pt-6">
                <TabsList className="w-full justify-start sm:w-auto" aria-label="Form settings sections">
                  <TabsTrigger value="basics">Basics {errorDot("basics")}</TabsTrigger>
                  <TabsTrigger value="fields">
                    Fields
                    {draft.fields.length > 0 ? <TabsCount>{draft.fields.length}</TabsCount> : null}
                    {errorDot("fields")}
                  </TabsTrigger>
                  <TabsTrigger value="protection">Protection {errorDot("protection")}</TabsTrigger>
                  {form ? <TabsTrigger value="integration">Integration</TabsTrigger> : null}
                </TabsList>
              </div>

              {conflict ? (
                <Alert variant="warning" className="mb-5 mt-2">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Someone else changed this form</AlertTitle>
                  <AlertDescription>
                    <p>Your changes weren't saved. Reload the latest version, then make them again.</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-3"
                      loading={reloading}
                      onClick={() => void reloadLatest()}
                    >
                      {!reloading ? <RotateCw /> : null}
                      Reload latest version
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : saveMutation.error ? (
                <div className="mb-5 mt-2">
                  <FormErrorBanner
                    error={saveMutation.error}
                    title={form ? "Unable to save form" : "Unable to create form"}
                  />
                </div>
              ) : null}

              <TabsContent value="basics" className="mt-3">
                <FieldGroup>
                  <Field label="Name" htmlFor="form-name" required error={errors.name}>
                    <Input
                      id="form-name"
                      autoFocus={!form}
                      placeholder="Contact form"
                      maxLength={FORM_LIMITS.name}
                      value={draft.name}
                      aria-invalid={Boolean(errors.name)}
                      onChange={(e) =>
                        change({
                          name: e.target.value,
                          ...(slugTouched ? {} : { slug: slugifyText(e.target.value).slice(0, 64).replace(/-+$/, "") }),
                        })
                      }
                    />
                  </Field>
                  <Field
                    label="Form ID"
                    htmlFor="form-slug"
                    required
                    error={errors.slug}
                    description={
                      form && draft.slug.trim() !== form.slug
                        ? "Changing this changes the submission URL. Pages that use the old one will stop working."
                        : "Part of the submission URL."
                    }
                  >
                    <Input
                      id="form-slug"
                      className="font-mono text-xs"
                      placeholder="contact"
                      maxLength={64}
                      value={draft.slug}
                      aria-invalid={Boolean(errors.slug)}
                      onChange={(e) => {
                        setSlugTouched(true);
                        change({ slug: e.target.value });
                      }}
                    />
                  </Field>
                  <Field label="Description" htmlFor="form-description" optional>
                    <Textarea
                      id="form-description"
                      placeholder="Where this form is used and who follows up."
                      maxLength={FORM_LIMITS.description}
                      value={draft.description}
                      onChange={(e) => change({ description: e.target.value })}
                    />
                  </Field>
                  <Field
                    label="Status"
                    htmlFor="form-status"
                    description={FORM_STATUS_META[draft.status].description}
                  >
                    <Select value={draft.status} onValueChange={(v) => change({ status: v as FormStatus })}>
                      <SelectTrigger id="form-status">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(FORM_STATUS_META) as FormStatus[]).map((s) => (
                          <SelectItem key={s} value={s}>
                            {FORM_STATUS_META[s].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </FieldGroup>
              </TabsContent>

              <TabsContent value="fields" className="mt-3">
                <FormFieldHints
                  fields={draft.fields}
                  onChange={(fields) => change({ fields })}
                  strictFields={draft.settings.strictFields}
                  onStrictFieldsChange={(strictFields) => change({ settings: { ...draft.settings, strictFields } })}
                  errors={errors}
                />
              </TabsContent>

              <TabsContent value="protection" className="mt-3">
                <FormProtectionFields draft={draft} form={form} onChange={change} errors={errors} />
              </TabsContent>

              {form ? (
                <TabsContent value="integration" className="mt-3">
                  <FormIntegration form={form} />
                </TabsContent>
              ) : null}
            </Tabs>
          ) : form ? (
            <FormIntegration form={form} />
          ) : null}
        </SheetBody>

        {canManage ? (
          <SheetFooter className="sm:justify-between">
            <div className="text-sm text-muted-foreground">{form && dirty ? <UnsavedChangesHint /> : null}</div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                disabled={saveMutation.isPending}
                onClick={() => {
                  if (guard.current()) onOpenChange(false);
                }}
              >
                {form && !dirty ? "Close" : "Cancel"}
              </Button>
              <Button type="submit" loading={saveMutation.isPending} disabled={!dirty || conflict}>
                {saveMutation.isPending ? null : form ? <Save /> : <Plus />}
                {form ? "Save Changes" : "Create Form"}
              </Button>
            </div>
          </SheetFooter>
        ) : null}
      </form>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
            <AlertDialogDescription>
              {form ? "The form stays as it was last saved." : "This form hasn't been created yet."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Editing</AlertDialogCancel>
            <AlertDialogAction onClick={() => onOpenChange(false)}>Discard Changes</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
