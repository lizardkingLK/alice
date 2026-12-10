'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@repo/ui/components/ui/card';
import { Button } from '@repo/ui/components/ui/button';
import { Badge } from '@repo/ui/components/ui/badge';
import { Input } from '@repo/ui/components/ui/input';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@repo/ui/components/ui/tooltip';
import { TruncatedText } from '@repo/ui/components/ui/truncated-text';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  FileCode,
  Info,
  Layers,
  Lock,
  PanelRightClose,
  PencilIcon,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  SlidersHorizontal,
  Trash2,
  X,
} from '@repo/ui/lib/icons';
import { cn } from '@repo/ui/lib/utils';
import { persistProjectFieldsEditorOpen } from '@/app/projects/_helpers/project-fields-editor-storage';
import {
  ProjectFieldsConfigSchema,
  DynamicFieldTypeEnum,
  SchemaValidationStatusEnum,
  TypeofEnum,
} from '@repo/types';
import {
  updateProjectFieldsConfig,
  type Project,
} from '@/app/projects/_services/projects.mutations.client';
import { ProjectFieldsErrorDialog } from './project-fields-error-dialog';
import { GenerateFieldsAliceDialog } from './generate-fields-alice-dialog';
import { LoadTemplateDialog } from './load-template-dialog';
import { ProjectFieldEditorDialog } from './project-field-editor-dialog';

const DEFAULT_EMPTY_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: DynamicFieldTypeEnum.OBJECT,
  title: 'Project Dynamic Work-Item Fields',
  description: 'Custom metadata fields configured for project work items',
  properties: {},
  additionalProperties: true,
};

interface ProjectFieldsWorkspaceProps {
  readonly project: Project;
  readonly isManagerOrAdmin: boolean;
  readonly currentUserId?: string | null;
  readonly initialEditorOpen?: boolean;
}

type ParsedProperty = {
  key: string;
  type: string;
  title: string;
  description?: string;
  enum?: string[];
  format?: string;
  default?: unknown;
};

function parseCurrentSchemaObject(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === TypeofEnum.OBJECT &&
      !Array.isArray(parsed)
    ) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Keep empty base schema
  }
  return {};
}

function formatTemplateUpdateMessage(
  addedCount: number,
  removedCount: number
): string {
  const messages: Partial<Record<'both' | 'added' | 'removed', string>> = {
    ...(addedCount > 0 && removedCount > 0
      ? {
          both: `Updated templates: added ${addedCount} and removed ${removedCount} ${
            removedCount === 1 ? 'field' : 'fields'
          }. Review and save when ready.`,
        }
      : {}),
    ...(addedCount > 0 && removedCount <= 0
      ? {
          added: `Added ${addedCount} template ${
            addedCount === 1 ? 'field' : 'fields'
          }. Review and save when ready.`,
        }
      : {}),
    ...(removedCount > 0 && addedCount <= 0
      ? {
          removed: `Removed ${removedCount} template ${
            removedCount === 1 ? 'field' : 'fields'
          }. Review and save when ready.`,
        }
      : {}),
  };

  return (
    messages.both ??
    messages.added ??
    messages.removed ??
    'Templates updated. Review and save when ready.'
  );
}

export function ProjectFieldsWorkspace({
  project,
  isManagerOrAdmin,
  currentUserId = null,
  initialEditorOpen = true,
}: Readonly<ProjectFieldsWorkspaceProps>) {
  const router = useRouter();
  const initialConfigText = useMemo(() => {
    if (
      project.attributes_config &&
      typeof project.attributes_config === TypeofEnum.OBJECT &&
      Object.keys(project.attributes_config).length > 0
    ) {
      return JSON.stringify(project.attributes_config, null, 2);
    }
    return JSON.stringify(DEFAULT_EMPTY_SCHEMA, null, 2);
  }, [project.attributes_config]);

  const [schemaText, setSchemaText] = useState<string>(initialConfigText);
  const [savedSchemaText, setSavedSchemaText] =
    useState<string>(initialConfigText);
  const hasUnsavedChanges = schemaText !== savedSchemaText;
  const [currentUpdatedAt, setCurrentUpdatedAt] = useState<string>(
    () => project.updated_at || new Date().toISOString()
  );

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Chromium still requires returnValue for the dialog (deprecated but needed).
      event.returnValue = ''; // NOSONAR
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (project.updated_at) {
      setCurrentUpdatedAt(project.updated_at);
    }
  }, [project.updated_at]);

  const [isSaving, setIsSaving] = useState(false);
  const [fieldSearch, setFieldSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(initialEditorOpen);
  const [editorActionStatus, setEditorActionStatus] = useState<
    | { kind: 'idle' }
    | { kind: 'done' }
    | { kind: 'error'; label: string; detail: string }
  >({ kind: 'idle' });
  const [isAliceDialogOpen, setIsAliceDialogOpen] = useState(false);
  const [fieldEditorState, setFieldEditorState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    key?: string;
    property?: Record<string, unknown>;
  }>({ open: false, mode: 'create' });

  const handleEditorOpenChange = (open: boolean) => {
    setEditorOpen(open);
    persistProjectFieldsEditorOpen(currentUserId, open);
  };
  const [isLoadTemplateDialogOpen, setIsLoadTemplateDialogOpen] =
    useState(false);
  const [validationResult, setValidationResult] = useState<{
    status: SchemaValidationStatusEnum;
    message?: string;
  }>({ status: SchemaValidationStatusEnum.UNVALIDATED });

  // Auto-dismiss green success messages after a few seconds
  useEffect(() => {
    if (validationResult.status === SchemaValidationStatusEnum.VALID) {
      const timer = setTimeout(() => {
        setValidationResult({ status: SchemaValidationStatusEnum.UNVALIDATED });
      }, 4500);
      return () => clearTimeout(timer);
    }
  }, [validationResult]);

  useEffect(() => {
    if (editorActionStatus.kind === 'done') {
      const timer = setTimeout(
        () => setEditorActionStatus({ kind: 'idle' }),
        4000
      );
      return () => clearTimeout(timer);
    }
  }, [editorActionStatus]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lineNumbersRef = useRef<HTMLDivElement>(null);

  const lineCount = useMemo(() => {
    return schemaText ? schemaText.split('\n').length : 1;
  }, [schemaText]);

  const [errorDialogState, setErrorDialogState] = useState<{
    open: boolean;
    error: string | null;
    title?: string;
    description?: string;
  }>({
    open: false,
    error: null,
  });
  const [fieldToRemove, setFieldToRemove] = useState<Pick<
    ParsedProperty,
    'key' | 'title'
  > | null>(null);

  const showErrorDialog = (
    error: string,
    title?: string,
    description?: string
  ) => {
    setErrorDialogState({
      open: true,
      error,
      title,
      description,
    });
  };

  const handleEditorScroll = () => {
    if (lineNumbersRef.current && textareaRef.current) {
      lineNumbersRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const textarea = e.currentTarget;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const value = textarea.value;
      const newValue = value.substring(0, start) + '  ' + value.substring(end);
      setSchemaText(newValue);
      if (validationResult.status !== SchemaValidationStatusEnum.UNVALIDATED) {
        setValidationResult({ status: SchemaValidationStatusEnum.UNVALIDATED });
      }
      requestAnimationFrame(() => {
        textarea.selectionStart = textarea.selectionEnd = start + 2;
      });
    }
  };

  // Parse properties from current schema text for the visual cards
  const { parsedProperties, parseError } = useMemo(() => {
    try {
      const parsed = JSON.parse(schemaText);
      if (
        !parsed ||
        typeof parsed !== TypeofEnum.OBJECT ||
        Array.isArray(parsed)
      ) {
        return {
          parsedProperties: [] as ParsedProperty[],
          parseError: 'Root schema must be a JSON object.',
        };
      }

      if (parsed.type && parsed.type !== DynamicFieldTypeEnum.OBJECT) {
        return {
          parsedProperties: [] as ParsedProperty[],
          parseError: 'Root schema "type" must be "object".',
        };
      }

      const properties = parsed.properties;
      if (
        !properties ||
        typeof properties !== TypeofEnum.OBJECT ||
        Array.isArray(properties)
      ) {
        return { parsedProperties: [] as ParsedProperty[], parseError: null };
      }

      const list: ParsedProperty[] = Object.entries(properties).map(
        ([key, prop]) => {
          const propertyRecord =
            prop && typeof prop === TypeofEnum.OBJECT
              ? (prop as Record<string, unknown>)
              : {};
          const itemsRecord =
            propertyRecord.items &&
            typeof propertyRecord.items === TypeofEnum.OBJECT
              ? (propertyRecord.items as Record<string, unknown>)
              : undefined;
          let enumOptions: string[] | undefined;
          if (Array.isArray(propertyRecord.enum)) {
            enumOptions = propertyRecord.enum.map(String);
          } else if (Array.isArray(itemsRecord?.enum)) {
            enumOptions = itemsRecord.enum.map(String);
          }
          return {
            key,
            type:
              typeof propertyRecord.type === TypeofEnum.STRING
                ? (propertyRecord.type as string)
                : 'unknown',
            title:
              typeof propertyRecord.title === TypeofEnum.STRING
                ? (propertyRecord.title as string)
                : key,
            description:
              typeof propertyRecord.description === TypeofEnum.STRING
                ? (propertyRecord.description as string)
                : undefined,
            enum: enumOptions,
            format:
              typeof propertyRecord.format === TypeofEnum.STRING
                ? (propertyRecord.format as string)
                : undefined,
            default: propertyRecord.default,
          };
        }
      );

      return { parsedProperties: list, parseError: null };
    } catch (err) {
      return {
        parsedProperties: [] as ParsedProperty[],
        parseError: err instanceof Error ? err.message : 'Invalid JSON syntax',
      };
    }
  }, [schemaText]);

  // Extract error line number if parse error mentions "line X" (as seen in user image 1)
  const highlightedErrorLine = useMemo(() => {
    const errorStr =
      parseError ||
      (validationResult.status === SchemaValidationStatusEnum.INVALID
        ? validationResult.message
        : null);
    if (!errorStr) return null;
    const match = errorStr.match(/line\s+(\d+)/i);
    const line = match?.[1];
    return line ? Number.parseInt(line, 10) : null;
  }, [parseError, validationResult]);

  const handleBeautify = () => {
    try {
      const parsed = JSON.parse(schemaText);
      setSchemaText(JSON.stringify(parsed, null, 2));
      setEditorActionStatus({ kind: 'done' });
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Invalid JSON syntax';
      setEditorActionStatus({
        kind: 'error',
        label: 'Syntax error',
        detail,
      });
    }
  };

  const existingPropertiesMap = useMemo(() => {
    try {
      const parsed = JSON.parse(schemaText);
      if (
        parsed &&
        typeof parsed === TypeofEnum.OBJECT &&
        parsed.properties &&
        typeof parsed.properties === TypeofEnum.OBJECT &&
        !Array.isArray(parsed.properties)
      ) {
        return parsed.properties as Record<string, unknown>;
      }
    } catch {
      // ignore
    }
    return {} as Record<string, unknown>;
  }, [schemaText]);

  const handleOpenLoadTemplate = () => {
    setIsLoadTemplateDialogOpen(true);
  };

  const handleApplyTemplates = (
    fieldsToAdd: Record<string, unknown>,
    keysToRemove: string[] = []
  ) => {
    const currentSchema = parseCurrentSchemaObject(schemaText);
    const existingProps =
      currentSchema.properties &&
      typeof currentSchema.properties === TypeofEnum.OBJECT &&
      !Array.isArray(currentSchema.properties)
        ? { ...(currentSchema.properties as Record<string, unknown>) }
        : {};

    // Remove keys that were unselected
    for (const key of keysToRemove) {
      delete existingProps[key];
    }

    // Merge in selected template fields
    const mergedProps = {
      ...existingProps,
      ...fieldsToAdd,
    };

    const updatedSchema = {
      $schema:
        currentSchema.$schema || 'https://json-schema.org/draft/2020-12/schema',
      type: DynamicFieldTypeEnum.OBJECT,
      title: currentSchema.title || 'Project Dynamic Work-Item Fields',
      description:
        currentSchema.description ||
        'Custom metadata fields configured for project work items',
      ...currentSchema,
      properties: mergedProps,
      additionalProperties: currentSchema.additionalProperties ?? true,
    };

    const formatted = JSON.stringify(updatedSchema, null, 2);
    setSchemaText(formatted);

    const newlyAddedKeys = Object.keys(fieldsToAdd).filter(
      (k) => !existingPropertiesMap[k]
    );
    const addedCount = newlyAddedKeys.length;
    const removedCount = keysToRemove.length;

    setValidationResult({
      status: SchemaValidationStatusEnum.VALID,
      message: formatTemplateUpdateMessage(addedCount, removedCount),
    });
  };

  const handleAddTemplates = (newFields: Record<string, unknown>) => {
    handleApplyTemplates(newFields, []);
  };

  const handleSaveSingleField = (
    key: string,
    property: Record<string, unknown>,
    previousKey?: string
  ) => {
    const currentSchema = parseCurrentSchemaObject(schemaText);
    const existingProps =
      currentSchema.properties &&
      typeof currentSchema.properties === TypeofEnum.OBJECT &&
      !Array.isArray(currentSchema.properties)
        ? { ...(currentSchema.properties as Record<string, unknown>) }
        : {};

    const updatedProps: Record<string, unknown> = {};
    if (previousKey && previousKey !== key) {
      for (const [existingKey, existingVal] of Object.entries(existingProps)) {
        if (existingKey === previousKey) {
          updatedProps[key] = property;
        } else {
          updatedProps[existingKey] = existingVal;
        }
      }
      if (!(key in updatedProps)) {
        updatedProps[key] = property;
      }
    } else {
      Object.assign(updatedProps, existingProps, { [key]: property });
    }

    const updatedSchema = {
      $schema:
        currentSchema.$schema || 'https://json-schema.org/draft/2020-12/schema',
      type: DynamicFieldTypeEnum.OBJECT,
      title: currentSchema.title || 'Project Dynamic Work-Item Fields',
      description:
        currentSchema.description ||
        'Custom metadata fields configured for project work items',
      ...currentSchema,
      properties: updatedProps,
      additionalProperties: currentSchema.additionalProperties ?? true,
    };

    setSchemaText(JSON.stringify(updatedSchema, null, 2));
    setValidationResult({
      status: SchemaValidationStatusEnum.UNVALIDATED,
    });
  };

  const handleConfirmFieldRemoval = () => {
    if (!fieldToRemove) return;

    const currentSchema = parseCurrentSchemaObject(schemaText);
    const currentProperties = currentSchema.properties;
    if (
      !currentProperties ||
      typeof currentProperties !== TypeofEnum.OBJECT ||
      Array.isArray(currentProperties)
    ) {
      setFieldToRemove(null);
      return;
    }

    const updatedProperties = {
      ...(currentProperties as Record<string, unknown>),
    };
    delete updatedProperties[fieldToRemove.key];

    setSchemaText(
      JSON.stringify(
        {
          ...currentSchema,
          properties: updatedProperties,
        },
        null,
        2
      )
    );
    setValidationResult({
      status: SchemaValidationStatusEnum.UNVALIDATED,
    });
    setFieldToRemove(null);
  };

  const handleValidate = () => {
    try {
      const parsed = JSON.parse(schemaText);
      const validation = ProjectFieldsConfigSchema.safeParse(parsed);
      if (!validation.success) {
        const issues = validation.error.issues
          .map((i) => `• ${i.path.join('.') || 'root'}: ${i.message}`)
          .join('\n');
        setEditorActionStatus({
          kind: 'error',
          label: 'Failed',
          detail: issues,
        });
        return;
      }

      setEditorActionStatus({ kind: 'done' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid JSON syntax';
      setEditorActionStatus({
        kind: 'error',
        label: 'Syntax error',
        detail: msg,
      });
    }
  };

  const handleSave = async () => {
    if (!isManagerOrAdmin) {
      showErrorDialog(
        'Only project managers and administrators can save field schemas.',
        'Permission Denied',
        'You do not have permission to modify dynamic field configurations.'
      );
      return;
    }

    let parsedConfig: unknown;
    try {
      parsedConfig = JSON.parse(schemaText);
    } catch (err) {
      const detail = err instanceof Error ? `: ${err.message}` : '';
      showErrorDialog(
        `Cannot save invalid JSON${detail}. Please correct syntax errors first.`,
        'JSON Syntax Error'
      );
      return;
    }

    const validation = ProjectFieldsConfigSchema.safeParse(parsedConfig);
    if (!validation.success) {
      const issues = validation.error.issues
        .map((i) => `• ${i.path.join('.') || 'root'}: ${i.message}`)
        .join('\n');
      showErrorDialog(
        `Cannot save schema due to validation errors:\n\n${issues}`,
        'Schema Validation Error'
      );
      return;
    }

    setIsSaving(true);
    try {
      const targetUpdatedAt =
        currentUpdatedAt || project.updated_at || new Date().toISOString();
      const updated = await updateProjectFieldsConfig(
        project.id,
        validation.data,
        targetUpdatedAt
      );
      if (updated?.updated_at) {
        setCurrentUpdatedAt(updated.updated_at);
      }
      setSavedSchemaText(schemaText);
      setValidationResult({
        status: SchemaValidationStatusEnum.VALID,
        message: 'Changes saved to project.',
      });
      router.refresh();
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Failed to save dynamic fields schema.';
      showErrorDialog(
        msg,
        'Save Failed',
        'An error occurred while saving the dynamic fields schema to the server.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const normalizedFieldSearch = fieldSearch.trim().toLowerCase();
  const filteredProperties = useMemo(() => {
    if (!normalizedFieldSearch) {
      return parsedProperties;
    }
    const tokens = normalizedFieldSearch.split(/\s+/).filter(Boolean);
    return parsedProperties.filter((prop) => {
      const searchable = [
        prop.title,
        prop.key,
        prop.type,
        prop.format ?? '',
        prop.description ?? '',
        ...(prop.enum ?? []),
        prop.default === undefined ? '' : String(prop.default),
      ]
        .join(' ')
        .toLowerCase();
      return tokens.every((token) => searchable.includes(token));
    });
  }, [parsedProperties, normalizedFieldSearch]);

  const totalFieldLabel =
    parsedProperties.length === 1
      ? '1 field'
      : `${parsedProperties.length} fields`;
  const fieldCountBadgeLabel = normalizedFieldSearch
    ? `${filteredProperties.length} / ${parsedProperties.length} fields`
    : totalFieldLabel;

  const renderFieldsList = () => {
    if (parseError) {
      return (
        <Card className="border-border/80 bg-card/40 border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-10 text-center">
            <AlertTriangle className="text-muted-foreground/70 mb-2 size-8 stroke-1" />
            <p className="text-foreground text-sm font-medium">
              Unable to preview fields
            </p>
            <p className="text-muted-foreground mt-1 max-w-xs text-xs">
              Fix the JSON syntax error in the schema editor to preview
              configured fields.
            </p>
            {!editorOpen && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                className="mt-3"
                onClick={() => handleEditorOpenChange(true)}
              >
                <Code2 className="mr-1.5 size-3.5" />
                Open JSON editor
              </Button>
            )}
          </CardContent>
        </Card>
      );
    }

    if (parsedProperties.length === 0) {
      return (
        <Card className="border-border/80 bg-card/40 border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-10 text-center">
            <SlidersHorizontal className="text-muted-foreground/60 mb-2 size-8 stroke-1" />
            <p className="text-foreground text-sm font-medium">
              No dynamic fields configured yet
            </p>
            <p className="text-muted-foreground mt-1 max-w-xs text-xs">
              Define field properties in the JSON Schema editor, or click
              &quot;Load&quot; to populate common fields.
            </p>
          </CardContent>
        </Card>
      );
    }

    if (filteredProperties.length === 0) {
      return (
        <div className="flex h-full flex-col items-center justify-center py-10 text-center">
          <Search className="text-muted-foreground/50 mb-2 size-7 stroke-1" />
          <p className="text-foreground text-sm font-medium">
            No matching fields
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            No fields matched &quot;{fieldSearch.trim()}&quot;.
          </p>
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="mt-3"
            onClick={() => setFieldSearch('')}
          >
            Clear filter
          </Button>
        </div>
      );
    }

    return filteredProperties.map((prop) => (
      <Card
        key={prop.key}
        className="border-border/60 bg-card/70 hover:border-border transition-colors"
      >
        <CardHeader className="space-y-1 p-5 pb-3">
          <div className="flex items-start justify-between gap-3">
            <CardTitle className="text-foreground min-w-0 flex-1 text-sm font-semibold">
              <TruncatedText>{prop.title}</TruncatedText>
            </CardTitle>
            <div className="flex shrink-0 items-center gap-2">
              <Badge
                variant="secondary"
                className="px-2 py-0.5 font-mono text-[11px]"
              >
                {prop.format ? `${prop.type}:${prop.format}` : prop.type}
              </Badge>
              {isManagerOrAdmin && (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={isSaving}
                    aria-label={`Edit ${prop.title}`}
                    title={`Edit ${prop.title}`}
                    className="text-muted-foreground hover:text-foreground size-7"
                    onClick={() =>
                      setFieldEditorState({
                        open: true,
                        mode: 'edit',
                        key: prop.key,
                        property: existingPropertiesMap[prop.key] as
                          Record<string, unknown> | undefined,
                      })
                    }
                  >
                    <PencilIcon className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={isSaving}
                    aria-label={`Remove ${prop.title}`}
                    title={`Remove ${prop.title}`}
                    className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 size-7"
                    onClick={() =>
                      setFieldToRemove({
                        key: prop.key,
                        title: prop.title,
                      })
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </>
              )}
            </div>
          </div>
          <CardDescription className="text-muted-foreground font-mono text-xs">
            <TruncatedText>{`key: ${prop.key}`}</TruncatedText>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 p-5 pt-2 text-xs">
          {prop.description && (
            <p className="text-muted-foreground line-clamp-2 leading-relaxed">
              {prop.description}
            </p>
          )}
          {prop.enum && prop.enum.length > 0 && (
            <div className="space-y-2">
              <span className="text-muted-foreground block text-[11px] font-medium">
                Allowed options:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {prop.enum.map((opt) => (
                  <Badge
                    key={opt}
                    variant="outline"
                    className="bg-muted/40 px-2.5 py-0.5 text-[11px]"
                  >
                    {opt}
                  </Badge>
                ))}
              </div>
            </div>
          )}
          {prop.default !== undefined && (
            <p className="text-muted-foreground text-[11px]">
              Default: <code className="font-mono">{String(prop.default)}</code>
            </p>
          )}
        </CardContent>
      </Card>
    ));
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="text-primary size-5 shrink-0" />
          <h2 className="text-foreground text-xl font-semibold tracking-tight">
            Dynamic Fields
          </h2>
          <TooltipProvider delayDuration={200}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="About Dynamic Fields"
                  className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex size-6 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none"
                >
                  <Info className="size-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right" className="max-w-sm leading-relaxed">
                Configure custom metadata fields for work items in this project
                using standard JSON Schema. Dynamic fields adapt to agile
                workflows (Scrum, Kanban, SAFe) and appear on work-item details
                without blocking core workflows.
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={handleSave}
          disabled={
            !isManagerOrAdmin ||
            isSaving ||
            !hasUnsavedChanges ||
            Boolean(parseError)
          }
          className="bg-primary text-primary-foreground hover:bg-primary/90 min-w-20"
        >
          <Save className="mr-1.5 size-3.5" />
          {isSaving ? 'Saving…' : 'Save'}
        </Button>
      </div>

      {/* Access Warning if not Manager/Admin */}
      {!isManagerOrAdmin && (
        <div className="border-border bg-muted/40 text-muted-foreground flex items-center gap-3 rounded-lg border p-3 text-sm">
          <Lock className="size-4 shrink-0 text-amber-500" />
          <span>
            You have view-only access to this project&apos;s dynamic fields
            configuration. Only project managers and administrators can edit and
            save schemas.
          </span>
        </div>
      )}

      {/* Validation Status Banner */}
      {validationResult.status === SchemaValidationStatusEnum.VALID && (
        <div className="flex items-center justify-between gap-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-700 transition-all duration-300 dark:text-emerald-400">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="size-4 shrink-0" />
            <span>{validationResult.message}</span>
          </div>
          <button
            type="button"
            onClick={() =>
              setValidationResult({
                status: SchemaValidationStatusEnum.UNVALIDATED,
              })
            }
            className="rounded p-0.5 text-emerald-700/60 transition-colors hover:text-emerald-700 dark:text-emerald-400/60 dark:hover:text-emerald-400"
            aria-label="Dismiss message"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {validationResult.status === SchemaValidationStatusEnum.INVALID && (
        <div className="border-destructive/20 bg-destructive/10 text-destructive flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm">
          <AlertTriangle className="size-4 shrink-0" />
          <span className="font-medium">{validationResult.message}</span>
        </div>
      )}

      {/* Two-Pane Fixed-Height Split: Left Cards + Collapsible Right JSON Schema */}
      <div className="flex h-[calc(100vh-14.5rem)] max-h-[760px] min-h-[460px] flex-col gap-4 lg:flex-row">
        {/* Left Pane: Configured Fields */}
        <section
          aria-label="Configured fields"
          className={cn(
            'border-border bg-card/40 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border',
            editorOpen && 'lg:basis-5/12'
          )}
        >
          <div className="border-border/60 bg-muted/20 shrink-0 space-y-2.5 border-b p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="text-muted-foreground size-4 shrink-0" />
                <h3 className="text-foreground text-sm font-semibold tracking-tight">
                  Configured Fields
                </h3>
              </div>
              <Badge variant="secondary" className="font-mono text-xs">
                {fieldCountBadgeLabel}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative w-full sm:w-80">
                <Search
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={fieldSearch}
                  onChange={(e) => setFieldSearch(e.target.value)}
                  placeholder="Filter by name, key, type, or option…"
                  aria-label="Filter configured fields"
                  className="h-8 pr-8 pl-8 text-xs"
                />
                {fieldSearch ? (
                  <button
                    type="button"
                    onClick={() => setFieldSearch('')}
                    aria-label="Clear field filter"
                    className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setFieldEditorState({ open: true, mode: 'create' })
                  }
                  disabled={!isManagerOrAdmin || isSaving}
                  title="Create a new custom field"
                >
                  <Plus className="mr-1.5 size-3.5" />
                  New
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleOpenLoadTemplate}
                  disabled={!isManagerOrAdmin || isSaving}
                  title="Select and load standard templates"
                >
                  <RotateCcw className="mr-1.5 size-3.5" />
                  Load
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setIsAliceDialogOpen(true)}
                  disabled={!isManagerOrAdmin || isSaving}
                  title="Generate Schema with Alice AI"
                >
                  <Sparkles className="mr-1.5 size-3.5 text-amber-500" />
                  Generate
                </Button>
              </div>
            </div>
          </div>

          <div
            className={cn(
              'min-h-0 flex-1 overflow-y-auto p-3.5',
              !editorOpen && filteredProperties.length > 0
                ? 'grid grid-cols-1 content-start gap-3 sm:grid-cols-2 xl:grid-cols-3'
                : 'space-y-3'
            )}
          >
            {renderFieldsList()}
          </div>
        </section>

        {/* Right Pane: JSON Schema Specification (collapsible vertical rail) */}
        {!editorOpen ? (
          <Button
            type="button"
            variant="outline"
            data-testid="project-fields-editor-expand"
            aria-expanded={false}
            aria-controls="project-fields-json-editor-panel"
            aria-label="Expand JSON schema editor"
            title="Expand JSON schema editor"
            onClick={() => handleEditorOpenChange(true)}
            className={cn(
              'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
              'hover:bg-muted/40 h-10 w-full shrink-0 rounded-xl px-0 shadow-none lg:h-full lg:min-h-0 lg:w-10'
            )}
          >
            <Code2 className="size-4 shrink-0" />
          </Button>
        ) : (
          <section
            id="project-fields-json-editor-panel"
            className="border-border bg-card/40 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border lg:basis-7/12"
          >
            <div className="border-border/60 bg-muted/20 shrink-0 space-y-2.5 border-b p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="json-schema-editor"
                    className="text-foreground text-sm font-semibold tracking-tight"
                  >
                    JSON Schema Specification
                  </label>
                  <TooltipProvider delayDuration={200}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label="Supported field types"
                          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex size-5 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none"
                        >
                          <Info className="size-3.5" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="right" className="max-w-xs">
                        Supports standard types: string, number, boolean, array,
                        and select options (enum).
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  data-testid="project-fields-editor-collapse"
                  aria-expanded
                  aria-controls="project-fields-json-editor-panel"
                  aria-label="Collapse JSON schema editor"
                  title="Collapse JSON schema editor"
                  onClick={() => handleEditorOpenChange(false)}
                  className="text-muted-foreground hover:text-foreground border-border/60 size-7 bg-transparent shadow-none"
                >
                  <PanelRightClose className="size-3.5" />
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleBeautify}
                  disabled={!isManagerOrAdmin || isSaving}
                  title="Format JSON with indentation"
                >
                  <FileCode className="mr-1.5 size-3.5" />
                  Beautify
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleValidate}
                  disabled={isSaving}
                  title="Validate JSON Schema syntax"
                >
                  <CheckCircle2 className="mr-1.5 size-3.5" />
                  Validate
                </Button>

                {editorActionStatus.kind === 'done' && !parseError && (
                  <span
                    role="status"
                    className="text-foreground ml-auto inline-flex items-center gap-1 text-xs font-medium"
                  >
                    <CheckCircle2 className="size-3.5 shrink-0" />
                    Done
                  </span>
                )}
                {(editorActionStatus.kind === 'error' || parseError) && (
                  <span
                    role="alert"
                    className="text-destructive ml-auto inline-flex items-center gap-1 text-xs font-medium"
                  >
                    <AlertTriangle className="size-3.5 shrink-0" />
                    <span>
                      {editorActionStatus.kind === 'error'
                        ? editorActionStatus.label
                        : 'Syntax error'}
                    </span>
                    <TooltipProvider delayDuration={150}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            aria-label="Error details"
                            className="text-destructive/80 hover:text-destructive focus-visible:ring-ring inline-flex size-4 items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none"
                          >
                            <Info className="size-3.5" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent
                          side="left"
                          className="max-w-sm whitespace-pre-line"
                        >
                          {editorActionStatus.kind === 'error'
                            ? editorActionStatus.detail
                            : parseError}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </span>
                )}
              </div>
            </div>

            <div className="bg-muted/20 focus-within:ring-ring relative flex min-h-0 flex-1 overflow-hidden font-mono text-xs focus-within:ring-1 md:text-sm">
              {/* Line Numbers Gutter */}
              <div
                ref={lineNumbersRef}
                aria-hidden="true"
                className="border-border/60 bg-muted/35 text-muted-foreground/45 shrink-0 overflow-hidden border-r py-4 pr-2 pl-3 text-right font-mono text-xs leading-6 select-none md:text-sm"
                style={{ minWidth: '3.25rem' }}
              >
                {Array.from({ length: lineCount }, (_, i) => {
                  const lineNum = i + 1;
                  const isError = highlightedErrorLine === lineNum;
                  return (
                    <div
                      key={lineNum}
                      className={`h-6 leading-6 transition-colors ${
                        isError
                          ? 'bg-destructive/20 text-destructive rounded-sm px-0.5 font-bold'
                          : ''
                      }`}
                      title={isError ? `Error near line ${lineNum}` : undefined}
                    >
                      {lineNum}
                    </div>
                  );
                })}
              </div>

              {/* Textarea Code Editor */}
              <textarea
                ref={textareaRef}
                id="json-schema-editor"
                value={schemaText}
                onChange={(e) => {
                  setSchemaText(e.target.value);
                  if (editorActionStatus.kind !== 'idle') {
                    setEditorActionStatus({ kind: 'idle' });
                  }
                  if (
                    validationResult.status !==
                    SchemaValidationStatusEnum.UNVALIDATED
                  ) {
                    setValidationResult({
                      status: SchemaValidationStatusEnum.UNVALIDATED,
                    });
                  }
                }}
                onScroll={handleEditorScroll}
                onKeyDown={handleKeyDown}
                disabled={!isManagerOrAdmin || isSaving}
                wrap="off"
                className="placeholder:text-muted-foreground h-full w-full resize-none overflow-auto bg-transparent px-4 py-4 font-mono text-xs leading-6 whitespace-pre outline-none disabled:cursor-not-allowed disabled:opacity-75 md:text-sm"
                placeholder="Enter JSON Schema..."
                spellCheck={false}
              />
            </div>
          </section>
        )}
      </div>

      {/* Generate with Alice Modal Dialog */}
      <GenerateFieldsAliceDialog
        open={isAliceDialogOpen}
        onOpenChange={setIsAliceDialogOpen}
        currentSchema={(() => {
          try {
            return JSON.parse(schemaText);
          } catch {
            return undefined;
          }
        })()}
        onGenerated={(newSchema) => {
          let mergedSchema = newSchema;
          try {
            const current = JSON.parse(schemaText);
            if (
              current &&
              typeof current === 'object' &&
              current.properties &&
              typeof current.properties === 'object'
            ) {
              const newObj = newSchema as {
                properties?: Record<string, unknown>;
              };
              mergedSchema = {
                ...current,
                ...newObj,
                properties: {
                  ...current.properties,
                  ...newObj.properties,
                },
              };
            }
          } catch {
            // Keep newSchema as is if existing schemaText is not valid JSON
          }

          const formatted = JSON.stringify(mergedSchema, null, 2);
          setSchemaText(formatted);
          setValidationResult({
            status: SchemaValidationStatusEnum.VALID,
            message:
              'Fields generated with Alice and merged with existing fields. Review and save when ready.',
          });
        }}
        onError={(err) => {
          setIsAliceDialogOpen(false);
          showErrorDialog(
            err,
            'Alice Schema Generation Failed',
            'Alice Assistant could not generate a valid schema for this request.'
          );
        }}
      />

      {/* Single Field Create/Edit Dialog */}
      <ProjectFieldEditorDialog
        open={fieldEditorState.open}
        onOpenChange={(open) =>
          setFieldEditorState((prev) => ({ ...prev, open }))
        }
        mode={fieldEditorState.mode}
        initialKey={fieldEditorState.key}
        initialProperty={fieldEditorState.property}
        existingKeys={Object.keys(existingPropertiesMap)}
        canEdit={isManagerOrAdmin && !isSaving}
        onSave={handleSaveSingleField}
      />

      {/* Load Template Selection Dialog */}
      <LoadTemplateDialog
        open={isLoadTemplateDialogOpen}
        onOpenChange={setIsLoadTemplateDialogOpen}
        projectId={project.id}
        existingProperties={existingPropertiesMap}
        onAddTemplates={handleAddTemplates}
        onApplyTemplates={handleApplyTemplates}
      />

      <ProjectFieldsErrorDialog
        open={fieldToRemove !== null}
        title={
          fieldToRemove ? `Remove Field: ${fieldToRemove.title}` : undefined
        }
        description="Remove this field from the current draft? Existing work-item values will be preserved. Use Save Changes to apply the updated field configuration."
        error={
          fieldToRemove
            ? `Field: ${fieldToRemove.title} (key: ${fieldToRemove.key})`
            : null
        }
        showCancel={true}
        cancelText="Cancel"
        confirmText="Remove"
        onConfirm={handleConfirmFieldRemoval}
        onClose={() => setFieldToRemove(null)}
        onOpenChange={(open) => {
          if (!open) setFieldToRemove(null);
        }}
      />

      {/* Sprint-Capacity-Style Error Popup Dialog */}
      <ProjectFieldsErrorDialog
        open={errorDialogState.open}
        title={errorDialogState.title}
        description={errorDialogState.description}
        error={errorDialogState.error}
        onOpenChange={(open) => {
          if (!open) {
            setErrorDialogState((prev) => ({ ...prev, open: false }));
          }
        }}
        onClose={() =>
          setErrorDialogState((prev) => ({ ...prev, open: false }))
        }
      />
    </div>
  );
}
