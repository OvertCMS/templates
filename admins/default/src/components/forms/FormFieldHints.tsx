import { ArrowDown, ArrowUp, ListPlus, Plus, Trash2 } from "lucide-react";
import type { FormFieldType } from "@/api/types";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  FORM_FIELD_TYPES,
  FORM_LIMITS,
  emptyFieldDraft,
  fieldTypeHasOptions,
  type FormDraftErrors,
  type FormFieldDraft,
} from "@/lib/forms";

export function FormFieldHints({
  fields,
  onChange,
  strictFields,
  onStrictFieldsChange,
  errors,
}: {
  fields: FormFieldDraft[];
  onChange: (fields: FormFieldDraft[]) => void;
  strictFields: boolean;
  onStrictFieldsChange: (value: boolean) => void;
  errors: FormDraftErrors;
}) {
  const patch = (id: string, changes: Partial<FormFieldDraft>) =>
    onChange(fields.map((f) => (f.id === id ? { ...f, ...changes } : f)));

  const move = (index: number, delta: -1 | 1) => {
    const next = [...fields];
    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(index + delta, 0, item);
    onChange(next);
  };

  const addButton = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={fields.length >= FORM_LIMITS.fields}
      onClick={() => onChange([...fields, emptyFieldDraft()])}
    >
      <Plus />
      Add Field Hint
    </Button>
  );

  return (
    <div className="space-y-5">
      <p className="text-sm leading-relaxed text-muted-foreground">
        Hints are optional. The form accepts any field your site sends, and new fields show up in the inbox on their own.
        Add hints to label and order columns, or to check values before they are stored. The one exception is a field that
        holds a nested object, which needs a JSON hint.
      </p>

      {fields.length === 0 ? (
        <EmptyState
          size="sm"
          icon={ListPlus}
          title="No field hints"
          description="This form works as it is. Add a hint only when you want labels or checks."
          action={addButton}
        />
      ) : (
        <>
          <ol className="divide-y divide-border rounded-lg border border-border" aria-label="Field hints">
            {fields.map((field, index) => {
              const name = field.label.trim() || field.key.trim() || `field ${index + 1}`;
              const error = errors[`fields.${field.id}`];
              return (
                <li key={field.id} className="space-y-4 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-sm font-medium text-foreground">
                      <span className="mr-2 tabular-nums text-faint">{index + 1}</span>
                      {field.label.trim() || field.key.trim() || "New field"}
                    </span>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost-muted"
                        aria-label={`Move ${name} up`}
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost-muted"
                        aria-label={`Move ${name} down`}
                        disabled={index === fields.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost-muted"
                        aria-label={`Remove ${name}`}
                        onClick={() => onChange(fields.filter((f) => f.id !== field.id))}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Key" htmlFor={`${field.id}-key`} error={error}>
                      <Input
                        id={`${field.id}-key`}
                        className="font-mono text-xs"
                        placeholder="email"
                        value={field.key}
                        aria-invalid={Boolean(error)}
                        onChange={(e) => patch(field.id, { key: e.target.value })}
                      />
                    </Field>
                    <Field label="Label" htmlFor={`${field.id}-label`}>
                      <Input
                        id={`${field.id}-label`}
                        placeholder="Email address"
                        maxLength={FORM_LIMITS.fieldLabel}
                        value={field.label}
                        onChange={(e) => patch(field.id, { label: e.target.value })}
                      />
                    </Field>
                    <Field label="Type" htmlFor={`${field.id}-type`}>
                      <Select value={field.type} onValueChange={(v) => patch(field.id, { type: v as FormFieldType })}>
                        <SelectTrigger id={`${field.id}-type`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {FORM_FIELD_TYPES.map((t) => (
                            <SelectItem key={t.value} value={t.value}>
                              {t.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>

                  {fieldTypeHasOptions(field.type) ? (
                    <Field
                      label="Options"
                      htmlFor={`${field.id}-options`}
                      description="One per line. Leave empty to accept any value."
                    >
                      <Textarea
                        id={`${field.id}-options`}
                        className="min-h-20"
                        value={field.options}
                        onChange={(e) => patch(field.id, { options: e.target.value })}
                      />
                    </Field>
                  ) : null}

                  <div className="flex flex-wrap gap-x-6 gap-y-2.5">
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={field.required}
                        onCheckedChange={(v) => patch(field.id, { required: v === true })}
                      />
                      Required
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox checked={field.hidden} onCheckedChange={(v) => patch(field.id, { hidden: v === true })} />
                      Hidden from the inbox table
                    </label>
                  </div>
                </li>
              );
            })}
          </ol>
          {addButton}
        </>
      )}

      <Field
        orientation="horizontal"
        label="Only keep hinted fields"
        htmlFor="form-strict-fields"
        description={
          fields.length === 0
            ? "Drops fields that have no hint. Has no effect until you add one."
            : "Drops any field that isn't listed above before the submission is stored."
        }
        className="border-t border-border pt-5"
      >
        <Switch id="form-strict-fields" checked={strictFields} onCheckedChange={onStrictFieldsChange} />
      </Field>
    </div>
  );
}
