import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  toast,
} from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiError } from "../api/client";
import { changePassword } from "./accountApi";

const PASSWORD_ERROR_KEYS: Record<string, string> = {
  wrong_password: "shell.wrongPassword",
  weak_password: "shell.weakPassword",
};

export function ChangePasswordDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function reset(nextOpen: boolean) {
    if (!nextOpen) {
      setCurrent("");
      setNext("");
      setRepeat("");
      setError(null);
    }
    onOpenChange(nextOpen);
  }

  async function handleSave() {
    if (next !== repeat) {
      setError(t("shell.passwordMismatch"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await changePassword(current, next);
      toast(t("shell.passwordChanged"));
      reset(false);
    } catch (err) {
      const key = err instanceof ApiError ? PASSWORD_ERROR_KEYS[err.code] : undefined;
      setError(
        key ? t(key) : err instanceof ApiError ? err.message : t("common.somethingWentWrong"),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("shell.changePassword")}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          <Input
            label={t("shell.currentPassword")}
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(event) => setCurrent(event.currentTarget.value)}
          />
          <Input
            label={t("shell.newPassword")}
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(event) => setNext(event.currentTarget.value)}
          />
          <Input
            label={t("shell.confirmPassword")}
            type="password"
            autoComplete="new-password"
            value={repeat}
            onChange={(event) => setRepeat(event.currentTarget.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => reset(false)}>
            {t("shell.cancel")}
          </Button>
          <Button
            loading={saving}
            disabled={!current || !next || !repeat}
            onClick={() => void handleSave()}
          >
            {t("shell.changePassword")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
