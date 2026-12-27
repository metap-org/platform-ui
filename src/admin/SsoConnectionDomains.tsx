import { useState } from "react";
import { Badge, Button, Input, SettingsRow, SettingsSection, toast } from "@metap/ui";
import { useTranslation } from "react-i18next";
import { ApiError } from "../api/client";
import { ConfirmButton } from "./ConfirmButton";
import { useSsoConnectionActions, type SsoConnection } from "./ssoConnectionsApi";

/** The domains a connection owns: add one, publish its TXT record, check it, take it away. Only a
 *  verified domain routes a sign-in to the connection or is enforced. */
export function SsoConnectionDomains({ connection }: { connection: SsoConnection }) {
  const { t } = useTranslation();
  const actions = useSsoConnectionActions();
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ domain: string; text: string } | null>(null);

  function problem(err: unknown, domain: string): string {
    if (err instanceof ApiError) {
      switch (err.code) {
        case "domain_not_verified":
          return t("workspace.ssoDomainNotFound", { host: `_metap-verify.${domain}` });
        case "unique_violation":
          return t("workspace.ssoDomainClaimed");
        case "sso_domain_taken":
          return t("workspace.ssoConnDomainTaken", { domain });
      }
    }
    return err instanceof Error ? err.message : t("common.somethingWentWrong");
  }

  // `target` is where a failure is shown ("" under the add field), `name` the domain it names.
  async function run(
    key: string,
    target: string,
    work: () => Promise<unknown>,
    done?: string,
    name = target,
  ) {
    setBusy(key);
    setMessage(null);
    try {
      await work();
      if (done) toast(done);
      return true;
    } catch (err) {
      setMessage({ domain: target, text: problem(err, name) });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function add() {
    const name = domain.trim().toLowerCase().replace(/^@/, "");
    if (!name) return;
    const ok = await run("add", "", () => actions.addDomain(connection.id, name), undefined, name);
    if (ok) setDomain("");
  }

  return (
    <SettingsSection
      title={t("workspace.ssoDomainProof")}
      description={t("workspace.ssoConnDomainsHint")}
    >
      {connection.domains.length > 0 ? (
        <ul className="flex w-full flex-col divide-y divide-border rounded-md border border-border">
          {connection.domains.map((d) => (
            <li key={d.domain} className="flex flex-col gap-2 p-3">
              <div className="flex items-center gap-2">
                <span className="font-medium">{d.domain}</span>
                <Badge variant={d.status === "verified" ? "success-soft" : "warning-soft"}>
                  {d.status === "verified"
                    ? t("workspace.ssoDomainVerified")
                    : t("workspace.ssoDomainPending")}
                </Badge>
                <div className="ml-auto">
                  <ConfirmButton
                    label={t("workspace.ssoConnDomainRemove")}
                    description={t("workspace.ssoConnDomainRemoveConfirm", { domain: d.domain })}
                    destructive
                    busy={busy === `remove:${d.domain}`}
                    onConfirm={() =>
                      void run(`remove:${d.domain}`, d.domain, () =>
                        actions.removeDomain(connection.id, d.domain),
                      )
                    }
                  />
                </div>
              </div>
              {d.status === "pending" ? (
                <>
                  <p className="text-xs text-muted-foreground">{t("workspace.ssoDomainHow")}</p>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                    <dt className="text-muted-foreground">{t("workspace.ssoDomainHost")}</dt>
                    <dd className="break-all font-mono">{d.verifyHost}</dd>
                    <dt className="text-muted-foreground">{t("workspace.ssoDomainValue")}</dt>
                    <dd className="break-all font-mono">{d.verifyValue}</dd>
                  </dl>
                  <div>
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busy === `verify:${d.domain}`}
                      onClick={() =>
                        void run(
                          `verify:${d.domain}`,
                          d.domain,
                          () => actions.verifyDomain(connection.id, d.domain),
                          t("workspace.ssoDomainVerifiedToast", { domain: d.domain }),
                        )
                      }
                    >
                      {t("workspace.ssoDomainCheck")}
                    </Button>
                  </div>
                </>
              ) : null}
              {message && message.domain === d.domain ? (
                <p className="text-xs text-destructive">{message.text}</p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <SettingsRow label={t("workspace.ssoConnDomainAdd")} controlWidth="wide">
        <div className="flex w-full flex-col gap-1">
          <div className="flex w-full gap-2">
            <Input
              className="flex-1"
              aria-label={t("workspace.ssoConnDomainAdd")}
              placeholder="example.com"
              value={domain}
              onChange={(e) => setDomain(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void add();
              }}
            />
            <Button
              size="sm"
              variant="outline"
              loading={busy === "add"}
              disabled={!domain.trim()}
              onClick={() => void add()}
            >
              {t("workspace.ssoConnDomainAddButton")}
            </Button>
          </div>
          {message && message.domain === "" ? (
            <p className="text-xs text-destructive">{message.text}</p>
          ) : null}
        </div>
      </SettingsRow>
    </SettingsSection>
  );
}
