'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@repo/ui/components/ui/dialog';
import { Button } from '@repo/ui/components/ui/button';
import { Textarea } from '@repo/ui/components/ui/textarea';
import { Badge } from '@repo/ui/components/ui/badge';
import { Sparkles, Loader2 } from '@repo/ui/lib/icons';
import { generateFieldsSchemaWithAlice } from '@/app/chat/_services/chat.mutations.client';

/* eslint-disable no-unused-vars */
interface GenerateFieldsAliceDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly currentSchema?: unknown;
  readonly onGenerated: (schema: unknown) => void;
  readonly onError: (errorMessage: string) => void;
}
/* eslint-enable no-unused-vars */

import { STARTER_PROMPTS } from './generate-fields-alice-dialog.data';

export function GenerateFieldsAliceDialog({
  open,
  onOpenChange,
  currentSchema,
  onGenerated,
  onError,
}: Readonly<GenerateFieldsAliceDialogProps>) {
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  const handleGenerate = async () => {
    if (!prompt.trim() || isGenerating) return;

    setIsGenerating(true);
    try {
      const response = await generateFieldsSchemaWithAlice(
        prompt.trim(),
        currentSchema
      );
      if (response?.schema) {
        onGenerated(response.schema);
        onOpenChange(false);
        setPrompt('');
      } else {
        throw new Error('No schema returned by Alice Assistant.');
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to generate dynamic fields schema.';
      onError(message);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-5 p-6 sm:max-w-lg">
        <DialogHeader className="space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="bg-primary/10 text-primary rounded-md p-2">
              <Sparkles className="size-4" />
            </div>
            <DialogTitle>Generate Fields with Alice</DialogTitle>
          </div>
          <DialogDescription className="leading-relaxed">
            Describe your team&apos;s custom fields in natural language. Alice
            will generate a validated JSON Schema compliant with project
            standards.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-1">
          <div className="space-y-2.5">
            <label
              htmlFor="alice-fields-prompt"
              className="text-foreground block text-xs font-medium"
            >
              What custom fields does your project need?
            </label>
            <Textarea
              id="alice-fields-prompt"
              placeholder="e.g. I want every work item in this project to have a MoSCoW rating (Must, Should, Could, Won't), acceptance criteria text, and a release notes checkbox."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              disabled={isGenerating}
              className="resize-none p-3.5 font-sans text-sm leading-relaxed"
            />
          </div>

          <div className="space-y-2.5">
            <span className="text-muted-foreground block text-xs font-medium">
              Suggestions:
            </span>
            <div className="flex flex-wrap gap-2">
              {STARTER_PROMPTS.map((suggestion) => (
                <Badge
                  key={suggestion}
                  variant="outline"
                  className="hover:bg-accent hover:text-accent-foreground cursor-pointer px-3 py-1.5 text-xs font-normal transition-colors"
                  onClick={() =>
                    setPrompt((prev) =>
                      prev ? `${prev}, and ${suggestion}` : suggestion
                    )
                  }
                >
                  + {suggestion}
                </Badge>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2.5 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isGenerating}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleGenerate}
            disabled={!prompt.trim() || isGenerating}
            className="gap-1.5"
          >
            {isGenerating ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Generating Schema...
              </>
            ) : (
              <>
                <Sparkles className="size-4" />
                Generate Schema
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
