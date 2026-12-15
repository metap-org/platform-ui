import { useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  SettingsRow,
  SettingsSection,
  Skeleton,
  toast,
} from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiErrorMessage } from "../api/ApiErrorMessage";
import { relativeTime } from "../lib/dates";
import { MfaCodeInput, RecoveryCodesPanel } from "./MfaEnrollment";
import {
  describeMfaError,
  useAccountSecurityActions,
  useMfaStatus,
  type SecurityKey,
} from "./securityApi";
import { isWebAuthnSupported } from "./webauthnBrowser";

type KeyDialog =
  | { kind: "add"; passkey: boolean }
  | { kind: "rename"; key: SecurityKey }
  | { kind: "remove"; key: SecurityKey }
  | null;

/**
 * The signed-in person's security keys and passkeys (roadmap 130/131): list, add a security key
 * (second factor) or a passkey (signs in with no password), rename, remove. Adding or removing
 * needs the password and, when the person already has a second factor, a code, a recovery code or
 * a confirmation with one of their keys.
 */
export function SecurityKeysSection() {
  const { t, i18n } = useTranslation();
  const status = useMfaStatus();
  const [dialog, setDialog] = useState<KeyDialog>(null);
  const keys = status.data?.webauthn ?? [];
  const enabled = status.data?.enabled ?? false;
  const supported = isWebAuthnSupported();

  return (
    <SettingsSection
      title={t("security.keysTitle")}
      description={t("security.keysDescription")}
      actions={
        supported && status.data ? (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setDialog({ kind: "add", passkey: false })}
            >
              {t("security.addKey")}
            </Button>
            <Button size="sm" onClick={() => setDialog({ kind: "add", passkey: true })}>
              {t("security.addPasskey")}
            </Button>
          </div>
        ) : null
      }
    >
      {status.isLoading ? (
        <div className="px-4 py-3">
          <Skeleton className="h-8 w-full" />
        </div>
      ) : status.error ? (
        <div className="px-4 py-3">
          <ApiErrorMessage error={status.error} />
        </div>
      ) : (
        <>
          {!supported ? (
            <div className="px-4 py-3">
              <Alert>{t("security.webauthnUnsupported")}</Alert>
            </div>
          ) : null}
          {keys.length === 0 ? (
            <SettingsRow label={t("security.noKeys")} description={t("security.noKeysHint")} />
          ) : (
            keys.map((key) => (
              <SettingsRow
                key={key.id}
                label={key.name}
                description={
                  key.lastUsedAt
                    ? t("security.keyLastUsed", {
                        when: relativeTime(key.lastUsedAt, i18n.language),
                      })
                    : t("security.keyNeverUsed")
                }
                meta={
                  <span className="flex flex-wrap gap-1">
                    {key.passkey ? (
                      <Badge variant="success">{t("security.passkeyBadge")}</Badge>
                    ) : null}
                    {key.backupEligible ? (
                      <Badge variant="outline">{t("security.syncedBadge")}</Badge>
                    ) : null}
                    <span className="text-xs text-muted-foreground" title={key.createdAt}>
                      {t("security.keyAdded", { when: relativeTime(key.createdAt, i18n.language) })}
                    </span>
                  </span>
                }
              >
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDialog({ kind: "rename", key })}
                  >
                    {t("security.rename")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setDialog({ kind: "remove", key })}
                  >
                    {t("security.remove")}
                  </Button>
                </div>
              </SettingsRow>
            ))
          )}
        </>
      )}

      <AddKeyDialog
        open={dialog?.kind === "add"}
        passkey={dialog?.kind === "add" ? dialog.passkey : false}
        needCode={enabled}
        hasKeys={keys.length > 0}
        onClose={() => setDialog(null)}
      />
      <RenameKeyDialog
        key={dialog?.kind === "rename" ? dialog.key.id : "rename"}
        keyToRename={dialog?.kind === "rename" ? dialog.key : null}
        onClose={() => setDialog(null)}
      />
      <RemoveKeyDialog
        keyToRemove={dialog?.kind === "remove" ? dialog.key : null}
        hasKeys={keys.length > 0}
        onClose={() => setDialog(null)}
      />
    </SettingsSection>
  );
}

type Proof = { password: string; code: string; keyConfirmed: boolean };
const NO_PROOF: Proof = { password: "", code: "", keyConfirmed: false };

/** The password, and a code (or a confirmation with a key) when the person already has a second factor. */
function ProofFields({
  proof,
  onChange,
  needCode,
  canUseKey,
  onError,
  onSubmit,
}: {
  proof: Proof;
  onChange: (next: Proof) => void;
  needCode: boolean;
  canUseKey: boolean;
  onError: (message: string | null) => void;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  const actions = useAccountSecurityActions();
  const [confirming, setConfirming] = useState(false);

  async function confirmWithKey() {
    setConfirming(true);
    onError(null);
    try {
      const { token } = await actions.confirmWithKey();
      onChange({ ...proof, code: token, keyConfirmed: true });
    } catch (err) {
      onError(describeMfaError(err, t));
    } finally {
      setConfirming(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Input
        label={t("security.passwordLabel")}
        type="password"
        autoComplete="current-password"
        value={proof.password}
        onChange={(event) => onChange({ ...proof, password: event.currentTarget.value })}
        onKeyDown={(event) => event.key === "Enter" && onSubmit()}
      />
      <p className="-mt-2 text-xs text-muted-foreground">{t("security.passwordSsoHint")}</p>
      {needCode ? (
        proof.keyConfirmed ? (
          <Alert>{t("security.keyConfirmed")}</Alert>
        ) : (
          <>
            <MfaCodeInput
              label={t("security.codeOrRecoveryLabel")}
              value={proof.code}
              onChange={(code) => onChange({ ...proof, code })}
              onSubmit={onSubmit}
            />
            {canUseKey ? (
              <Button
                size="sm"
                variant="outline"
                className="self-start"
                loading={confirming}
                onClick={() => void confirmWithKey()}
              >
                {t("security.confirmWithKey")}
              </Button>
            ) : null}
          </>
        )
      ) : null}
    </div>
  );
}

function AddKeyDialog({
  open,
  passkey,
  needCode,
  hasKeys,
  onClose,
}: {
  open: boolean;
  passkey: boolean;
  needCode: boolean;
  hasKeys: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const actions = useAccountSecurityActions();
  const [name, setName] = useState("");
  const [proof, setProof] = useState<Proof>(NO_PROOF);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);

  function close() {
    setName("");
    setProof(NO_PROOF);
    setError(null);
    setCodes(null);
    onClose();
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const result = await actions.registerKey({
        name,
        password: proof.password,
        code: proof.code,
        passkey,
      });
      if (result.recoveryCodes.length > 0) {
        setCodes(result.recoveryCodes);
      } else {
        close();
        toast(t("security.keyAddedToast"));
      }
    } catch (err) {
      setError(describeMfaError(err, t));
      // A code or a key confirmation is used by the attempt, whatever came of it.
      setProof((p) => ({ ...p, code: "", keyConfirmed: false }));
    } finally {
      setBusy(false);
    }
  }

  // The password may stay empty (an account that signs in only through SSO has none); a code is
  // needed once the person has a second factor.
  const ready = needCode ? proof.code.trim() !== "" : true;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {passkey ? t("security.addPasskeyTitle") : t("security.addKeyTitle")}
          </DialogTitle>
          {codes ? null : (
            <DialogDescription>
              {passkey ? t("security.addPasskeyDescription") : t("security.addKeyDescription")}
            </DialogDescription>
          )}
        </DialogHeader>
        {codes ? (
          <RecoveryCodesPanel
            codes={codes}
            onDone={() => {
              close();
              toast(t("security.keyAddedToast"));
            }}
          />
        ) : (
          <div className="flex flex-col gap-4">
            {error ? <Alert variant="destructive">{error}</Alert> : null}
            <Input
              label={t("security.keyName")}
              placeholder={
                passkey ? t("security.passkeyNamePlaceholder") : t("security.keyNamePlaceholder")
              }
              value={name}
              maxLength={64}
              onChange={(event) => setName(event.currentTarget.value)}
            />
            <ProofFields
              proof={proof}
              onChange={setProof}
              needCode={needCode}
              canUseKey={hasKeys}
              onError={setError}
              onSubmit={() => ready && void submit()}
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={close}>
                {t("shell.cancel")}
              </Button>
              <Button onClick={() => void submit()} disabled={!ready} loading={busy}>
                {passkey ? t("security.addPasskey") : t("security.addKey")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RenameKeyDialog({
  keyToRename,
  onClose,
}: {
  keyToRename: SecurityKey | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const actions = useAccountSecurityActions();
  const [name, setName] = useState(keyToRename?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!keyToRename) return;
    setBusy(true);
    setError(null);
    try {
      await actions.renameKey(keyToRename.id, name);
      onClose();
      toast(t("security.keyRenamedToast"));
    } catch (err) {
      setError(describeMfaError(err, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={keyToRename !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("security.renameTitle")}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          <Input
            label={t("security.keyName")}
            autoFocus
            value={name}
            maxLength={64}
            onChange={(event) => setName(event.currentTarget.value)}
            onKeyDown={(event) => event.key === "Enter" && name.trim() && void submit()}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              {t("shell.cancel")}
            </Button>
            <Button onClick={() => void submit()} disabled={!name.trim()} loading={busy}>
              {t("security.rename")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RemoveKeyDialog({
  keyToRemove,
  hasKeys,
  onClose,
}: {
  keyToRemove: SecurityKey | null;
  hasKeys: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const actions = useAccountSecurityActions();
  const [proof, setProof] = useState<Proof>(NO_PROOF);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function close() {
    setProof(NO_PROOF);
    setError(null);
    onClose();
  }

  async function submit() {
    if (!keyToRemove) return;
    setBusy(true);
    setError(null);
    try {
      await actions.removeKey(keyToRemove.id, { password: proof.password, code: proof.code });
      close();
      toast(t("security.keyRemovedToast"));
    } catch (err) {
      setError(describeMfaError(err, t));
      setProof((p) => ({ ...p, code: "", keyConfirmed: false }));
    } finally {
      setBusy(false);
    }
  }

  const ready = proof.code.trim() !== "";

  return (
    <Dialog open={keyToRemove !== null} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t("security.removeKeyTitle", { name: keyToRemove?.name ?? "" })}
          </DialogTitle>
          <DialogDescription>{t("security.removeKeyDescription")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          <ProofFields
            proof={proof}
            onChange={setProof}
            needCode
            canUseKey={hasKeys}
            onError={setError}
            onSubmit={() => ready && void submit()}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>
              {t("shell.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => void submit()}
              disabled={!ready}
              loading={busy}
            >
              {t("security.remove")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
