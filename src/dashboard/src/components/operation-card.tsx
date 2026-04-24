import { useState } from "react";
import { LoaderCircle, RotateCcw, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { requestApi, summarizeResponse } from "@/lib/api";
import {
  createInitialFormState,
  resolveOperationRequest,
  type FieldDefinition,
  type OperationDefinition,
} from "@/lib/operations";
import type { ApiResponseSnapshot, DashboardState, OperationFormState } from "@/lib/types";

type OperationCardProps = {
  operation: OperationDefinition;
  state: DashboardState;
  onStateChange: (
    updater: DashboardState | ((previous: DashboardState) => DashboardState),
  ) => void;
  onResponse: (snapshot: ApiResponseSnapshot) => void;
};

function renderFieldLabel(field: FieldDefinition) {
  return (
    <div className="space-y-1">
      <Label htmlFor={field.name} className="text-stone-200">
        {field.label}
      </Label>
      {field.description ? (
        <p className="text-xs leading-5 text-stone-500">{field.description}</p>
      ) : null}
    </div>
  );
}

export function OperationCard({
  operation,
  state,
  onStateChange,
  onResponse,
}: OperationCardProps) {
  const [formState, setFormState] = useState<OperationFormState>(() =>
    createInitialFormState(operation),
  );
  const [localStatus, setLocalStatus] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function updateField(name: string, value: string | string[]) {
    setFormState((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  function toggleMultiValue(field: FieldDefinition, value: string, checked: boolean) {
    const current = Array.isArray(formState[field.name]) ? (formState[field.name] as string[]) : [];
    const next = checked
      ? Array.from(new Set([...current, value]))
      : current.filter((entry) => entry !== value);
    updateField(field.name, next);
  }

  async function executeOperation() {
    setIsSubmitting(true);
    try {
      const prepared = resolveOperationRequest(operation, formState);
      const snapshot = await requestApi({
        state,
        authMode: operation.authMode,
        method: operation.method,
        path: prepared.path,
        body: prepared.body,
        query: prepared.query,
        onUserSessionChange: (session) => {
          onStateChange((previous) => ({
            ...previous,
            userSession: session,
            activeAuthMode:
              session || !previous.serviceSession ? previous.activeAuthMode : "service",
          }));
        },
      });
      onResponse(snapshot);
      setLocalStatus(summarizeResponse(snapshot));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Request preparation failed.";
      setLocalStatus(message);
    }
    setIsSubmitting(false);
  }

  function resetForm() {
    setFormState(createInitialFormState(operation));
    setLocalStatus(null);
  }

  return (
    <Card className="border-white/10 bg-white/5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur-xl">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base text-stone-100">{operation.label}</CardTitle>
            <CardDescription className="mt-1 text-sm leading-6 text-stone-400">
              {operation.description}
            </CardDescription>
          </div>
          <Badge
            className={
              operation.tone === "destructive"
                ? "border-rose-500/25 bg-rose-500/15 text-rose-200"
                : "border-white/10 bg-white/10 text-stone-200"
            }
          >
            {operation.method}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {operation.fields.map((field) => {
          const value = formState[field.name] ?? (field.kind === "multi-select" ? [] : "");

          if (field.kind === "select") {
            return (
              <div key={field.name} className="space-y-2">
                {renderFieldLabel(field)}
                <Select
                  value={Array.isArray(value) ? "" : value}
                  onValueChange={(nextValue) => updateField(field.name, nextValue)}
                >
                  <SelectTrigger className="border-white/10 bg-black/30 text-stone-50">
                    <SelectValue placeholder={field.placeholder || field.label} />
                  </SelectTrigger>
                  <SelectContent>
                    {field.options?.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            );
          }

          if (field.kind === "multi-select") {
            const selected = Array.isArray(value) ? value : [];
            return (
              <div key={field.name} className="space-y-3">
                {renderFieldLabel(field)}
                <div className="grid gap-2 rounded-3xl border border-white/10 bg-black/20 p-3">
                  {field.options?.map((option) => {
                    const checked = selected.includes(option.value);
                    return (
                      <label
                        key={option.value}
                        className="flex items-center gap-3 rounded-2xl border border-white/5 bg-white/[0.03] px-3 py-2 text-sm text-stone-200"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(nextValue) =>
                            toggleMultiValue(field, option.value, Boolean(nextValue))
                          }
                        />
                        <span>{option.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          }

          if (field.kind === "textarea" || field.kind === "json") {
            return (
              <div key={field.name} className="space-y-2">
                {renderFieldLabel(field)}
                <Textarea
                  id={field.name}
                  value={Array.isArray(value) ? value.join("\n") : value}
                  onChange={(event) => updateField(field.name, event.target.value)}
                  placeholder={field.placeholder}
                  className="min-h-28 border-white/10 bg-black/30 font-mono text-xs text-stone-50"
                />
              </div>
            );
          }

          return (
            <div key={field.name} className="space-y-2">
              {renderFieldLabel(field)}
              <Input
                id={field.name}
                type={field.kind === "password" ? "password" : field.kind === "number" ? "number" : field.kind === "datetime-local" ? "datetime-local" : "text"}
                min={field.min}
                step={field.step}
                value={Array.isArray(value) ? value.join(",") : value}
                onChange={(event) => updateField(field.name, event.target.value)}
                placeholder={field.placeholder}
                className="border-white/10 bg-black/30 text-stone-50"
              />
            </div>
          );
        })}

        {localStatus ? (
          <div className="rounded-2xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-stone-300">
            {localStatus}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={operation.tone === "destructive" ? "destructive" : "default"}
            className={
              operation.tone === "destructive"
                ? undefined
                : "bg-amber-300 text-stone-950 hover:bg-amber-200"
            }
            onClick={executeOperation}
            disabled={isSubmitting}
          >
            {isSubmitting ? <LoaderCircle className="size-4 animate-spin" /> : <Send className="size-4" />}
            Run
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="border-white/10 bg-white/10 text-stone-100 hover:bg-white/15"
            onClick={resetForm}
          >
            <RotateCcw className="size-4" />
            Reset
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
