'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@repo/ui/components/ui/dialog';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@repo/ui/components/ui/tabs';
import { Button } from '@repo/ui/components/ui/button';
import { Input } from '@repo/ui/components/ui/input';
import { Textarea } from '@repo/ui/components/ui/textarea';
import { Badge } from '@repo/ui/components/ui/badge';
import { Switch } from '@repo/ui/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@repo/ui/components/ui/select';
import {
  AlertTriangle,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  X,
} from '@repo/ui/lib/icons';
import {
  DynamicFieldFormatEnum,
  DynamicFieldPropertySchema,
  DynamicFieldTypeEnum,
  TypeofEnum,
} from '@repo/types';
import { SafeDynamicFieldsSection } from '@/app/work-items/_components/work-item-details/safe-dynamic-fields-section';

type FieldKind = 'text' | 'select' | 'number' | 'integer' | 'boolean' | 'array';

const FIELD_KEY_REGEX = /^[a-zA-Z0-9_-]+$/;
const NONE_FORMAT_VALUE = '__none__';
const NONE_DEFAULT_VALUE = '__none__';

const MANAGED_PROPERTY_KEYS = new Set([
  'type',
  'title',
  'description',
  'format',
  'enum',
  'items',
  'default',
]);

interface FieldDraft {
  key: string;
  title: string;
  kind: FieldKind;
  format: string;
  description: string;
  options: string[];
  defaultValue: string;
  defaultBool: boolean | null;
  extraKeywords: Record<string, unknown>;
}

export interface ProjectFieldEditorDialogProps {
  readonly open: boolean;
  // eslint-disable-next-line no-unused-vars
  readonly onOpenChange: (open: boolean) => void;
  readonly mode: 'create' | 'edit';
  readonly initialKey?: string;
  readonly initialProperty?: Record<string, unknown>;
  readonly existingKeys: readonly string[];
  readonly canEdit: boolean;
  readonly onSave: (
    // eslint-disable-next-line no-unused-vars
    key: string,
    // eslint-disable-next-line no-unused-vars
    property: Record<string, unknown>,
    // eslint-disable-next-line no-unused-vars
    previousKey?: string
  ) => void;
}

function toCamelCaseKey(label: string): string {
  const words = label
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '';
  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index === 0) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join('');
}

function resolveFieldKind(property?: Record<string, unknown>): FieldKind {
  const rawType = property?.type;
  if (rawType === DynamicFieldTypeEnum.NUMBER) return 'number';
  if (rawType === DynamicFieldTypeEnum.INTEGER) return 'integer';
  if (rawType === DynamicFieldTypeEnum.BOOLEAN) return 'boolean';
  if (rawType === DynamicFieldTypeEnum.ARRAY) return 'array';
  if (Array.isArray(property?.enum) && property.enum.length > 0) {
    return 'select';
  }
  return 'text';
}

function schemaTypeForKind(kind: FieldKind): DynamicFieldTypeEnum {
  if (kind === 'number') return DynamicFieldTypeEnum.NUMBER;
  if (kind === 'integer') return DynamicFieldTypeEnum.INTEGER;
  if (kind === 'boolean') return DynamicFieldTypeEnum.BOOLEAN;
  if (kind === 'array') return DynamicFieldTypeEnum.ARRAY;
  return DynamicFieldTypeEnum.STRING;
}

function extractExtraKeywords(
  raw?: Record<string, unknown>
): Record<string, unknown> {
  if (!raw) return {};
  const extra: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!MANAGED_PROPERTY_KEYS.has(k)) {
      extra[k] = v;
    }
  }
  return extra;
}

function draftFromProperty(
  key = '',
  property?: Record<string, unknown>
): FieldDraft {
  const kind = resolveFieldKind(property);
  const itemsRecord =
    property?.items && typeof property.items === TypeofEnum.OBJECT
      ? (property.items as Record<string, unknown>)
      : undefined;

  let options: string[] = [];
  if (kind === 'array' && Array.isArray(itemsRecord?.enum)) {
    options = itemsRecord.enum.map(String);
  } else if (kind === 'select' && Array.isArray(property?.enum)) {
    options = property.enum.map(String);
  }

  let defaultValue = '';
  let defaultBool: boolean | null = null;
  if (kind === 'boolean') {
    if (typeof property?.default === 'boolean') {
      defaultBool = property.default;
    }
  } else if (
    typeof property?.default === 'string' ||
    typeof property?.default === 'number' ||
    typeof property?.default === 'boolean'
  ) {
    defaultValue = String(property.default);
  }

  return {
    key,
    title: typeof property?.title === 'string' ? property.title : '',
    kind,
    format:
      kind === 'text' && typeof property?.format === 'string'
        ? property.format
        : '',
    description:
      typeof property?.description === 'string' ? property.description : '',
    options,
    defaultValue,
    defaultBool,
    extraKeywords: extractExtraKeywords(property),
  };
}

function resolveDefaultForProperty(draft: FieldDraft): unknown {
  if (draft.kind === 'boolean') {
    return draft.defaultBool ?? undefined;
  }

  const trimmed = draft.defaultValue.trim();
  if (!trimmed) return undefined;

  if (draft.kind === 'number' || draft.kind === 'integer') {
    const parsedNum =
      draft.kind === 'integer'
        ? Number.parseInt(trimmed, 10)
        : Number.parseFloat(trimmed);
    return Number.isNaN(parsedNum) ? undefined : parsedNum;
  }

  if (draft.kind === 'text' || draft.kind === 'select') {
    return trimmed;
  }

  return undefined;
}

function buildPropertyObject(draft: FieldDraft): Record<string, unknown> {
  const prop: Record<string, unknown> = {
    ...draft.extraKeywords,
    type: schemaTypeForKind(draft.kind),
    title: draft.title.trim() || draft.key.trim() || 'Untitled field',
  };

  if (draft.description.trim()) {
    prop.description = draft.description.trim();
  }

  if (draft.kind === 'text' && draft.format) {
    prop.format = draft.format;
  } else if (draft.kind === 'select' && draft.options.length > 0) {
    prop.enum = draft.options;
  } else if (draft.kind === 'array') {
    prop.items = {
      type: DynamicFieldTypeEnum.STRING,
      ...(draft.options.length > 0 ? { enum: draft.options } : {}),
    };
  }

  const resolvedDefault = resolveDefaultForProperty(draft);
  if (resolvedDefault !== undefined) {
    prop.default = resolvedDefault;
  }

  return prop;
}

function serializeSingleFieldJson(draft: FieldDraft): string {
  const key = draft.key.trim() || 'fieldKey';
  return JSON.stringify({ [key]: buildPropertyObject(draft) }, null, 2);
}

function parseSingleFieldJson(rawText: string): {
  key?: string;
  property?: Record<string, unknown>;
  error?: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Invalid JSON syntax',
    };
  }

  if (!parsed || typeof parsed !== TypeofEnum.OBJECT || Array.isArray(parsed)) {
    return { error: 'JSON must be an object with a single field key.' };
  }

  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length !== 1) {
    return {
      error:
        'JSON must contain exactly one top-level property (e.g. { "fieldKey": { ... } }).',
    };
  }

  const [entryKey, entryVal] = entries[0]!;
  if (!FIELD_KEY_REGEX.test(entryKey)) {
    return {
      error:
        'Field key must only contain letters, numbers, hyphens, and underscores.',
    };
  }

  const validation = DynamicFieldPropertySchema.safeParse(entryVal);
  if (!validation.success) {
    const firstIssue = validation.error.issues[0];
    return {
      error: firstIssue
        ? `${firstIssue.path.join('.') || 'field'}: ${firstIssue.message}`
        : 'Invalid field schema.',
    };
  }

  return {
    key: entryKey,
    property: entryVal as Record<string, unknown>,
  };
}

function validateFormDraft(draft: FieldDraft): string | null {
  if (!draft.title.trim()) return 'Field label is required.';
  const key = draft.key.trim();
  if (!key) return 'Field key is required.';
  if (!FIELD_KEY_REGEX.test(key)) {
    return 'Field key must only contain letters, numbers, hyphens, and underscores.';
  }
  if (draft.kind === 'select' && draft.options.length === 0) {
    return 'Add at least one option for a Select field.';
  }
  return null;
}

function getDefaultInputType(draft: FieldDraft): string {
  if (draft.kind === 'number' || draft.kind === 'integer') {
    return 'number';
  }
  if (draft.kind === 'text' && draft.format === DynamicFieldFormatEnum.DATE) {
    return 'date';
  }
  return 'text';
}

function DefaultValueControl({
  draft,
  canEdit,
  onDraftChange,
}: Readonly<{
  draft: FieldDraft;
  canEdit: boolean;
  // eslint-disable-next-line no-unused-vars
  onDraftChange: (updater: (prev: FieldDraft) => FieldDraft) => void;
}>) {
  if (draft.kind === 'boolean') {
    let boolLabel = 'Not set';
    if (draft.defaultBool === true) boolLabel = 'Yes (true)';
    else if (draft.defaultBool === false) boolLabel = 'No (false)';

    return (
      <div className="flex items-center gap-3 pt-1">
        <Switch
          id="dynamic-field-default"
          checked={Boolean(draft.defaultBool)}
          onCheckedChange={(checked) =>
            onDraftChange((prev) => ({ ...prev, defaultBool: checked }))
          }
          disabled={!canEdit}
        />
        <span className="text-muted-foreground text-xs">{boolLabel}</span>
        {draft.defaultBool !== null && canEdit && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() =>
              onDraftChange((prev) => ({ ...prev, defaultBool: null }))
            }
          >
            Clear
          </Button>
        )}
      </div>
    );
  }

  if (draft.kind === 'select' && draft.options.length > 0) {
    return (
      <Select
        value={draft.defaultValue || NONE_DEFAULT_VALUE}
        onValueChange={(val) =>
          onDraftChange((prev) => ({
            ...prev,
            defaultValue: val === NONE_DEFAULT_VALUE ? '' : val,
          }))
        }
        disabled={!canEdit}
      >
        <SelectTrigger id="dynamic-field-default" className="h-9">
          <SelectValue placeholder="No default" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE_DEFAULT_VALUE}>No default</SelectItem>
          {draft.options.map((opt) => (
            <SelectItem key={opt} value={opt}>
              {opt}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  return (
    <Input
      id="dynamic-field-default"
      type={getDefaultInputType(draft)}
      step={draft.kind === 'integer' ? '1' : 'any'}
      value={draft.defaultValue}
      onChange={(e) =>
        onDraftChange((prev) => ({ ...prev, defaultValue: e.target.value }))
      }
      placeholder="Leave empty for no default"
      disabled={!canEdit}
      className="h-9 text-sm"
    />
  );
}

export function ProjectFieldEditorDialog({
  open,
  onOpenChange,
  mode,
  initialKey,
  initialProperty,
  existingKeys,
  canEdit,
  onSave,
}: Readonly<ProjectFieldEditorDialogProps>) {
  const [activeTab, setActiveTab] = useState<'form' | 'preview' | 'json'>(
    'form'
  );
  const [draft, setDraft] = useState<FieldDraft>(() =>
    draftFromProperty(initialKey, initialProperty)
  );
  const [keyManuallyEdited, setKeyManuallyEdited] = useState(mode === 'edit');
  const [optionInput, setOptionInput] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [previewValues, setPreviewValues] = useState<Record<string, unknown>>(
    {}
  );

  useEffect(() => {
    if (!open) return;
    const nextDraft = draftFromProperty(initialKey, initialProperty);
    setDraft(nextDraft);
    setKeyManuallyEdited(mode === 'edit');
    setOptionInput('');
    setActiveTab('form');
    setJsonText(serializeSingleFieldJson(nextDraft));
    setJsonError(null);
    setSubmitError(null);
    const builtProp = buildPropertyObject(nextDraft);
    setPreviewValues(
      nextDraft.key && builtProp.default !== undefined
        ? { [nextDraft.key]: builtProp.default }
        : {}
    );
  }, [open, mode, initialKey, initialProperty]);

  const conflictKeys = useMemo(() => {
    const set = new Set(existingKeys);
    if (mode === 'edit' && initialKey) {
      set.delete(initialKey);
    }
    return set;
  }, [existingKeys, mode, initialKey]);

  const builtProperty = useMemo(() => buildPropertyObject(draft), [draft]);
  const previewKey = draft.key.trim() || 'previewField';

  const previewSchema = useMemo(
    () => ({
      type: 'object' as const,
      properties: { [previewKey]: builtProperty },
      additionalProperties: true,
    }),
    [previewKey, builtProperty]
  );

  const supportsOptions = draft.kind === 'select' || draft.kind === 'array';

  const handleTabChange = (nextTab: string) => {
    const tab = nextTab as 'form' | 'preview' | 'json';
    if (activeTab === 'json' && tab !== 'json') {
      const parsed = parseSingleFieldJson(jsonText);
      if (parsed.error) {
        setJsonError(parsed.error);
        return;
      }
      if (parsed.key && parsed.property) {
        setDraft(draftFromProperty(parsed.key, parsed.property));
        setKeyManuallyEdited(true);
        setJsonError(null);
      }
    }
    if (tab === 'json') {
      setJsonText(serializeSingleFieldJson(draft));
      setJsonError(null);
    }
    if (tab === 'preview') {
      const defaultVal = builtProperty.default;
      setPreviewValues((prev) => {
        if (prev[previewKey] !== undefined) return prev;
        return defaultVal !== undefined ? { [previewKey]: defaultVal } : {};
      });
    }
    setActiveTab(tab);
  };

  const handleTitleChange = (title: string) => {
    setSubmitError(null);
    setDraft((prev) => ({
      ...prev,
      title,
      key: keyManuallyEdited ? prev.key : toCamelCaseKey(title),
    }));
  };

  const handleKeyChange = (key: string) => {
    setSubmitError(null);
    setKeyManuallyEdited(true);
    setDraft((prev) => ({ ...prev, key }));
  };

  const handleKindChange = (nextKind: FieldKind) => {
    setSubmitError(null);
    const keepOptions = nextKind === 'select' || nextKind === 'array';
    setDraft((prev) => ({
      ...prev,
      kind: nextKind,
      format: nextKind === 'text' ? prev.format : '',
      options: keepOptions ? prev.options : [],
      defaultValue: '',
      defaultBool: null,
    }));
  };

  const handleAddOption = () => {
    const trimmed = optionInput.trim();
    if (!trimmed) return;
    if (!draft.options.includes(trimmed)) {
      setDraft((prev) => ({ ...prev, options: [...prev.options, trimmed] }));
    }
    setOptionInput('');
  };

  const handleRemoveOption = (opt: string) => {
    setDraft((prev) => ({
      ...prev,
      options: prev.options.filter((item) => item !== opt),
      defaultValue: prev.defaultValue === opt ? '' : prev.defaultValue,
    }));
  };

  const handleApplyJson = () => {
    const parsed = parseSingleFieldJson(jsonText);
    if (parsed.error) {
      setJsonError(parsed.error);
      return;
    }
    if (parsed.key && parsed.property) {
      setDraft(draftFromProperty(parsed.key, parsed.property));
      setKeyManuallyEdited(true);
      setJsonError(null);
      setSubmitError(null);
    }
  };

  const handleSave = () => {
    let finalKey = draft.key.trim();
    let finalProperty = buildPropertyObject(draft);

    if (activeTab === 'json') {
      const parsed = parseSingleFieldJson(jsonText);
      if (parsed.error || !parsed.key || !parsed.property) {
        setJsonError(parsed.error ?? 'Invalid field JSON.');
        return;
      }
      finalKey = parsed.key;
      finalProperty = parsed.property;
    } else {
      const formError = validateFormDraft(draft);
      if (formError) {
        setSubmitError(formError);
        return;
      }
    }

    if (conflictKeys.has(finalKey)) {
      const msg = `A field with key "${finalKey}" already exists.`;
      if (activeTab === 'json') setJsonError(msg);
      else setSubmitError(msg);
      return;
    }

    const validation = DynamicFieldPropertySchema.safeParse(finalProperty);
    if (!validation.success) {
      const firstIssue = validation.error.issues[0];
      setSubmitError(
        firstIssue
          ? `${firstIssue.path.join('.') || 'field'}: ${firstIssue.message}`
          : 'Invalid field configuration.'
      );
      return;
    }

    onSave(finalKey, finalProperty, mode === 'edit' ? initialKey : undefined);
    onOpenChange(false);
  };

  const dialogTitle =
    mode === 'edit'
      ? draft.title.trim() || initialKey || 'Edit field'
      : draft.title.trim() || 'New field';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(90vh,48rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="shrink-0 space-y-1.5 border-b px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="bg-primary/10 text-primary rounded-md p-1.5">
              <SlidersHorizontal className="size-4" />
            </div>
            <DialogTitle>{dialogTitle}</DialogTitle>
          </div>
          <DialogDescription>
            Configure this field&apos;s properties, preview how it renders on
            work items, or edit its isolated JSON block. Click Save to apply it
            to the schema.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <Tabs
            value={activeTab}
            onValueChange={handleTabChange}
            className="w-full"
          >
            <TabsList>
              <TabsTrigger value="form">Form</TabsTrigger>
              <TabsTrigger value="preview">Preview</TabsTrigger>
              <TabsTrigger value="json">JSON</TabsTrigger>
            </TabsList>

            <TabsContent value="form" className="mt-5 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="dynamic-field-title"
                    className="text-foreground block text-xs font-medium"
                  >
                    Label
                  </label>
                  <Input
                    id="dynamic-field-title"
                    value={draft.title}
                    onChange={(e) => handleTitleChange(e.target.value)}
                    placeholder="e.g. MoSCoW Rating"
                    disabled={!canEdit}
                    className="h-9 text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="dynamic-field-key"
                    className="text-foreground block text-xs font-medium"
                  >
                    Key
                  </label>
                  <Input
                    id="dynamic-field-key"
                    value={draft.key}
                    onChange={(e) => handleKeyChange(e.target.value)}
                    placeholder="e.g. moscowRating"
                    disabled={!canEdit}
                    className="h-9 font-mono text-xs"
                  />
                  <p className="text-muted-foreground text-[11px]">
                    Letters, numbers, hyphens, and underscores only.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="dynamic-field-type"
                    className="text-foreground block text-xs font-medium"
                  >
                    Type
                  </label>
                  <Select
                    value={draft.kind}
                    onValueChange={(val) => handleKindChange(val as FieldKind)}
                    disabled={!canEdit}
                  >
                    <SelectTrigger id="dynamic-field-type" className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="text">Text (string)</SelectItem>
                      <SelectItem value="select">
                        Select / Dropdown (enum)
                      </SelectItem>
                      <SelectItem value="number">
                        Decimal number (number)
                      </SelectItem>
                      <SelectItem value="integer">
                        Whole number (integer)
                      </SelectItem>
                      <SelectItem value="boolean">
                        Toggle / Yes-No (boolean)
                      </SelectItem>
                      <SelectItem value="array">
                        Multi-select tags (array)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {draft.kind === 'text' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="dynamic-field-format"
                      className="text-foreground block text-xs font-medium"
                    >
                      Format
                    </label>
                    <Select
                      value={draft.format || NONE_FORMAT_VALUE}
                      onValueChange={(val) =>
                        setDraft((prev) => ({
                          ...prev,
                          format: val === NONE_FORMAT_VALUE ? '' : val,
                        }))
                      }
                      disabled={!canEdit}
                    >
                      <SelectTrigger id="dynamic-field-format" className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE_FORMAT_VALUE}>
                          Standard single-line
                        </SelectItem>
                        <SelectItem value={DynamicFieldFormatEnum.MULTILINE}>
                          Multiline text
                        </SelectItem>
                        <SelectItem value={DynamicFieldFormatEnum.DATE}>
                          Date (YYYY-MM-DD)
                        </SelectItem>
                        <SelectItem value={DynamicFieldFormatEnum.URI}>
                          URL / Link
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dynamic-field-description"
                  className="text-foreground block text-xs font-medium"
                >
                  Description
                </label>
                <Textarea
                  id="dynamic-field-description"
                  value={draft.description}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  placeholder="Optional helper text explaining how this field should be used."
                  rows={2}
                  disabled={!canEdit}
                  className="resize-none p-3 text-sm"
                />
              </div>

              {supportsOptions && (
                <div className="space-y-2.5">
                  <label
                    htmlFor="dynamic-field-option-input"
                    className="text-foreground block text-xs font-medium"
                  >
                    Allowed options{' '}
                    <span className="text-muted-foreground font-normal">
                      (optional)
                    </span>
                  </label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="dynamic-field-option-input"
                      value={optionInput}
                      onChange={(e) => setOptionInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddOption();
                        }
                      }}
                      placeholder="Add an option and press Enter…"
                      disabled={!canEdit}
                      className="h-9 flex-1 text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAddOption}
                      disabled={!canEdit || !optionInput.trim()}
                    >
                      <Plus className="mr-1 size-3.5" />
                      Add
                    </Button>
                  </div>
                  {draft.options.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {draft.options.map((opt) => (
                        <Badge
                          key={opt}
                          variant="secondary"
                          className="gap-1.5 px-2.5 py-1 text-xs font-normal"
                        >
                          <span>{opt}</span>
                          {canEdit && (
                            <button
                              type="button"
                              aria-label={`Remove option ${opt}`}
                              onClick={() => handleRemoveOption(opt)}
                              className="text-muted-foreground hover:text-foreground rounded-full"
                            >
                              <X className="size-3" />
                            </button>
                          )}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {draft.kind !== 'array' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="dynamic-field-default"
                    className="text-foreground block text-xs font-medium"
                  >
                    Default value{' '}
                    <span className="text-muted-foreground font-normal">
                      (optional)
                    </span>
                  </label>
                  <DefaultValueControl
                    draft={draft}
                    canEdit={canEdit}
                    onDraftChange={setDraft}
                  />
                </div>
              )}
            </TabsContent>

            <TabsContent value="preview" className="mt-5 space-y-4">
              <div className="border-border bg-muted/20 rounded-xl border p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-foreground text-xs font-semibold">
                      Work Item Sidebar Preview
                    </p>
                    <p className="text-muted-foreground text-[11px]">
                      Click the value below to test inline editing as it will
                      behave on work items.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() =>
                      setPreviewValues(
                        builtProperty.default !== undefined
                          ? { [previewKey]: builtProperty.default }
                          : {}
                      )
                    }
                  >
                    <RotateCcw className="mr-1 size-3" />
                    Reset
                  </Button>
                </div>

                <div className="border-border bg-card rounded-lg border px-4 py-2">
                  <SafeDynamicFieldsSection
                    schema={previewSchema}
                    values={previewValues}
                    onFieldChange={(k, val) =>
                      setPreviewValues((prev) => ({ ...prev, [k]: val }))
                    }
                  />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="json" className="mt-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-muted-foreground text-xs">
                  Isolated JSON block for this single field.
                </p>
                {canEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={handleApplyJson}
                  >
                    Apply JSON
                  </Button>
                )}
              </div>

              <Textarea
                aria-label="Field JSON snippet"
                value={jsonText}
                onChange={(e) => {
                  setJsonText(e.target.value);
                  setJsonError(null);
                }}
                readOnly={!canEdit}
                rows={12}
                spellCheck={false}
                className="bg-muted/20 resize-y p-3.5 font-mono text-xs leading-relaxed"
              />

              {jsonError && (
                <div className="border-destructive/20 bg-destructive/10 text-destructive flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
                  <AlertTriangle className="size-3.5 shrink-0" />
                  <span>{jsonError}</span>
                </div>
              )}
            </TabsContent>
          </Tabs>

          {submitError && (
            <div className="border-destructive/20 bg-destructive/10 text-destructive mt-4 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
              <AlertTriangle className="size-3.5 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}
        </div>

        <DialogFooter className="border-border m-0 shrink-0 gap-2.5 border-t px-6 py-3.5 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          {canEdit && (
            <Button type="button" onClick={handleSave}>
              Save
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
