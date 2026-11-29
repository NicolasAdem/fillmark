"use client";

import { ArrowLeft, ArrowRight, Mail, Sparkles, UserPlus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { sendCodeAction } from "@/app/auth/actions";
import { createTeamAction, listRegionsAction } from "@/app/new/actions";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Stepper } from "@/components/ui/stepper";
import { toast } from "@/components/ui/toast";
import { PERSON_COLORS } from "@/lib/types";
import { isEmail, parseInvitees, type Invitee } from "@/lib/data/invitees";
import { countryFromLocale } from "@/lib/data/locale";
import { LIMITS } from "@/lib/types";
import { Field, NumberStepper, SelectInput, TextInput } from "@/components/ui/fields";
import { SignInPanel } from "./sign-in-panel";

const STORAGE_KEY = "fillmark:new-team:v1";
const STEPS = ["team", "year", "invite"] as const;

interface Draft {
  teamName: string;
  yourName: string;
  email: string;
  year: number;
  country: string;
  region: string;
  coverage: { weekday: number; weekend: number; holiday: number };
  invitees: Invitee[];
  /** The address a sign-in code was last sent to (so going back and forth doesn't re-send). */
  codeSentTo: string | null;
}

export interface NewTeamWizardProps {
  countries: Array<{ code: string; name: string }>;
  /** Signed-in address, if any: then there's no code step. */
  sessionEmail: string | null;
  defaultYear: number;
}

export function NewTeamWizard({ countries, sessionEmail, defaultYear }: NewTeamWizardProps) {
  const t = useTranslations("newTeam");
  const te = useTranslations("team");
  const router = useRouter();

  const [step, setStep] = React.useState(0);
  const [direction, setDirection] = React.useState(1);
  const [draft, setDraft] = React.useState<Draft>({
    teamName: "",
    yourName: "",
    email: sessionEmail ?? "",
    year: defaultYear,
    country: "US",
    region: "",
    coverage: { weekday: 1, weekend: 1, holiday: 1 },
    invitees: [],
    codeSentTo: null,
  });
  const [hydrated, setHydrated] = React.useState(false);
  const [signedIn, setSignedIn] = React.useState(!!sessionEmail);
  const [localCode, setLocalCode] = React.useState<string | null>(null);
  const [awaitingCode, setAwaitingCode] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<
    Partial<Record<"teamName" | "yourName" | "email", string>>
  >({});
  const [regions, setRegions] = React.useState<Array<{ code: string; name: string }>>([]);
  const [inviteText, setInviteText] = React.useState("");
  const [inviteNote, setInviteNote] = React.useState<string | null>(null);
  const pendingFinish = React.useRef<boolean | null>(null);

  const update = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  // Restore a draft (the magic link may have opened this page in a fresh tab) and default
  // the country from the browser locale.
  React.useEffect(() => {
    let restored: Partial<Draft> | null = null;
    try {
      restored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    } catch {
      restored = null;
    }
    const known = new Set(countries.map((c) => c.code));
    const fromLocale = countryFromLocale(navigator.language, known);
    // One-time hydration from localStorage / the browser locale: they don't exist on the server.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft((d) => ({
      ...d,
      ...(fromLocale ? { country: fromLocale } : {}),
      ...(restored ?? {}),
      email: sessionEmail ?? restored?.email ?? d.email,
    }));
    setHydrated(true);
  }, [countries, sessionEmail]);

  React.useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Private mode: the wizard still works, it just can't resume.
    }
  }, [draft, hydrated]);

  React.useEffect(() => {
    let cancelled = false;
    void listRegionsAction(draft.country).then((list) => {
      if (cancelled) return;
      setRegions(list);
      setDraft((d) =>
        d.region && !list.some((r) => r.code === d.region) ? { ...d, region: "" } : d,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [draft.country]);

  const go = (to: number) => {
    setDirection(to > step ? 1 : -1);
    setStep(to);
  };

  const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

  const nextFromTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    const found: typeof errors = {};
    if (!draft.teamName.trim()) found.teamName = t("errors.teamName");
    if (!draft.yourName.trim()) found.yourName = t("errors.yourName");
    if (!isEmail(draft.email.trim())) found.email = t("errors.email");
    setErrors(found);
    if (Object.keys(found).length) return;

    const email = draft.email.trim().toLowerCase();
    update({ email });
    // Fire the sign-in email now, while they pick a country: by step 3 it has arrived.
    if (!signedIn && draft.codeSentTo !== email) {
      setBusy(true);
      const res = await sendCodeAction({
        email,
        next: "/new",
        name: draft.yourName.trim(),
        timezone: timezone(),
      });
      setBusy(false);
      if (res.ok) {
        setLocalCode(res.data.localCode ?? null);
        update({ codeSentTo: email });
      } else if (res.error !== "too_soon") {
        setErrors({ email: te(`errors.${res.error}`) });
        return;
      } else {
        update({ codeSentTo: email });
      }
    }
    go(1);
  };

  const addInvitees = (text: string): boolean => {
    const { invitees, rejected } = parseInvitees(text);
    if (!invitees.length) {
      setInviteNote(text.trim() ? t("invite.noEmail") : null);
      return false;
    }
    const own = (sessionEmail ?? draft.email).trim().toLowerCase();
    setDraft((d) => {
      const have = new Set(d.invitees.map((i) => i.email));
      const fresh = invitees.filter((i) => !have.has(i.email) && i.email !== own);
      const room = LIMITS.maxMembers - 1 - d.invitees.length;
      return { ...d, invitees: [...d.invitees, ...fresh.slice(0, Math.max(0, room))] };
    });
    setInviteNote(rejected.length ? t("invite.skipped", { names: rejected.join(", ") }) : null);
    return true;
  };

  const create = async (withInvites: boolean) => {
    setBusy(true);
    const res = await createTeamAction({
      name: draft.teamName.trim(),
      creatorName: draft.yourName.trim(),
      year: draft.year,
      country: draft.country,
      region: draft.region || null,
      coverage: draft.coverage,
      invitees: withInvites ? draft.invitees : [],
    });
    if (!res.ok) {
      setBusy(false);
      setAwaitingCode(false);
      toast.error(te(`errors.${res.error}`));
      return;
    }
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    toast.success(t("created.title", { team: draft.teamName.trim() }), {
      description: t("created.body"),
    });
    if (res.data.failed.length) {
      toast.warning(t("created.failed", { names: res.data.failed.join(", ") }));
    }
    router.push(`/t/${res.data.teamId}`);
  };

  const finish = async (withInvites: boolean) => {
    // Still-typed invitee in the box counts.
    if (withInvites && inviteText.trim()) addInvitees(inviteText);
    if (signedIn) return create(withInvites);
    pendingFinish.current = withInvites;
    setAwaitingCode(true);
  };

  const countryName = countries.find((c) => c.code === draft.country)?.name ?? draft.country;
  const years = [defaultYear - 1, defaultYear, defaultYear + 1, defaultYear + 2];
  const initialsFor = (name: string) => name;

  return (
    <div className="flex flex-col gap-6">
      <Stepper
        aria-label={t("progress", { step: step + 1, total: STEPS.length })}
        steps={STEPS.map((id) => ({ id, label: t(`steps.${id}`) }))}
        current={step}
        onStepClick={awaitingCode || busy ? undefined : go}
      />

      <Card className="overflow-hidden">
        <CardContent className="p-6 sm:p-8">
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
              key={awaitingCode ? "code" : step}
              custom={direction}
              initial={{ opacity: 0, x: direction * 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction * -24 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {awaitingCode ? (
                <div className="flex flex-col gap-4">
                  <SignInPanel
                    email={draft.email}
                    next="/new"
                    name={draft.yourName}
                    localCode={localCode}
                    sendOnMount={draft.codeSentTo !== draft.email}
                    onSignedIn={async () => {
                      setSignedIn(true);
                      await create(pendingFinish.current ?? true);
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    className="self-center"
                    disabled={busy}
                    onClick={() => setAwaitingCode(false)}
                  >
                    <ArrowLeft aria-hidden /> {t("back")}
                  </Button>
                </div>
              ) : step === 0 ? (
                <form onSubmit={nextFromTeam} className="flex flex-col gap-5" noValidate>
                  <StepTitle title={t("team.title")} body={t("team.body")} />
                  <Field label={t("team.name")} error={errors.teamName}>
                    {(p) => (
                      <TextInput
                        {...p}
                        autoFocus
                        placeholder={t("namePlaceholder")}
                        value={draft.teamName}
                        maxLength={80}
                        onChange={(e) => update({ teamName: e.target.value })}
                      />
                    )}
                  </Field>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label={t("team.yourName")} error={errors.yourName}>
                      {(p) => (
                        <TextInput
                          {...p}
                          autoComplete="name"
                          value={draft.yourName}
                          maxLength={60}
                          onChange={(e) => update({ yourName: e.target.value })}
                        />
                      )}
                    </Field>
                    <Field
                      label={t("team.email")}
                      hint={signedIn ? t("team.emailSignedIn") : t("team.emailHint")}
                      error={errors.email}
                    >
                      {(p) => (
                        <TextInput
                          {...p}
                          type="email"
                          autoComplete="email"
                          inputMode="email"
                          readOnly={signedIn}
                          value={draft.email}
                          onChange={(e) => update({ email: e.target.value })}
                        />
                      )}
                    </Field>
                  </div>
                  <Nav>
                    <Button type="submit" size="lg" loading={busy}>
                      {t("next")} <ArrowRight aria-hidden />
                    </Button>
                  </Nav>
                </form>
              ) : step === 1 ? (
                <div className="flex flex-col gap-6">
                  <StepTitle title={t("year.title")} body={t("year.body")} />
                  <div className="grid gap-5 sm:grid-cols-[120px_1fr]">
                    <Field label={t("year.year")}>
                      {(p) => (
                        <SelectInput
                          {...p}
                          value={draft.year}
                          onChange={(e) => update({ year: Number(e.target.value) })}
                        >
                          {years.map((y) => (
                            <option key={y} value={y}>
                              {y}
                            </option>
                          ))}
                        </SelectInput>
                      )}
                    </Field>
                    <Field label={t("year.country")} hint={t("year.countryHint")}>
                      {(p) => (
                        <SelectInput
                          {...p}
                          value={draft.country}
                          onChange={(e) => update({ country: e.target.value, region: "" })}
                        >
                          {countries.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.name}
                            </option>
                          ))}
                        </SelectInput>
                      )}
                    </Field>
                  </div>
                  {regions.length > 0 ? (
                    <Field
                      label={t("year.region")}
                      hint={t("year.regionHint", { country: countryName })}
                    >
                      {(p) => (
                        <SelectInput
                          {...p}
                          value={draft.region}
                          onChange={(e) => update({ region: e.target.value })}
                        >
                          <option value="">{t("year.wholeCountry")}</option>
                          {regions.map((r) => (
                            <option key={r.code} value={r.code}>
                              {r.name}
                            </option>
                          ))}
                        </SelectInput>
                      )}
                    </Field>
                  ) : null}
                  <fieldset className="flex flex-col gap-3">
                    <legend className="text-sm font-medium">{t("year.coverage")}</legend>
                    <p className="-mt-1 text-xs text-muted-foreground">{t("year.coverageHint")}</p>
                    <div className="grid gap-4 sm:grid-cols-3">
                      {(["weekday", "weekend", "holiday"] as const).map((kind) => (
                        <div
                          key={kind}
                          className="flex items-center justify-between gap-3 rounded-xl border bg-background px-4 py-3 sm:flex-col sm:items-start"
                        >
                          <span className="text-sm font-medium">{t(`year.kinds.${kind}`)}</span>
                          <NumberStepper
                            label={t(`year.kinds.${kind}`)}
                            value={draft.coverage[kind]}
                            min={0}
                            max={LIMITS.maxCoverage}
                            unit={t("year.people", { count: draft.coverage[kind] })}
                            onChange={(n) => update({ coverage: { ...draft.coverage, [kind]: n } })}
                          />
                        </div>
                      ))}
                    </div>
                  </fieldset>
                  <Nav>
                    <Button variant="ghost" onClick={() => go(0)}>
                      <ArrowLeft aria-hidden /> {t("back")}
                    </Button>
                    <Button size="lg" onClick={() => go(2)}>
                      {t("next")} <ArrowRight aria-hidden />
                    </Button>
                  </Nav>
                </div>
              ) : (
                <form
                  className="flex flex-col gap-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (inviteText.trim() && !addInvitees(inviteText)) return;
                    setInviteText("");
                  }}
                >
                  <StepTitle title={t("invite.title")} body={t("invite.body")} />
                  <Field label={t("invite.label")} hint={inviteNote ?? t("invite.hint")}>
                    {(p) => (
                      <div className="flex gap-2">
                        <TextInput
                          {...p}
                          autoFocus
                          value={inviteText}
                          placeholder={t("invite.placeholder")}
                          autoComplete="off"
                          onChange={(e) => {
                            setInviteText(e.target.value);
                            if (inviteNote) setInviteNote(null);
                          }}
                          onPaste={(e) => {
                            const text = e.clipboardData.getData("text");
                            if (
                              /[\n;,]/.test(text.trim()) ||
                              parseInvitees(text).invitees.length > 1
                            ) {
                              e.preventDefault();
                              if (addInvitees(text)) setInviteText("");
                            }
                          }}
                        />
                        <Button
                          type="submit"
                          variant="soft"
                          className="h-12 shrink-0"
                          onClick={(e) => {
                            e.preventDefault();
                            if (addInvitees(inviteText)) setInviteText("");
                          }}
                        >
                          <UserPlus aria-hidden /> {t("invite.add")}
                        </Button>
                      </div>
                    )}
                  </Field>
                  <ul
                    aria-label={t("invite.listLabel")}
                    className="flex min-h-10 flex-wrap gap-2"
                    data-testid="invitee-chips"
                  >
                    {draft.invitees.map((p, i) => (
                      <li
                        key={p.email}
                        className="flex items-center gap-2 rounded-full border bg-background py-1 pr-1 pl-1 text-sm"
                      >
                        <Avatar
                          size="xs"
                          person={{
                            name: initialsFor(p.name),
                            color: PERSON_COLORS[(i + 1) % PERSON_COLORS.length]!,
                          }}
                        />
                        <span className="font-medium">{p.name}</span>
                        <span className="hidden text-muted-foreground sm:inline">{p.email}</span>
                        <button
                          type="button"
                          aria-label={t("invite.remove", { name: p.name })}
                          className="inline-flex size-6 press items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
                          onClick={() =>
                            update({ invitees: draft.invitees.filter((x) => x.email !== p.email) })
                          }
                        >
                          <X className="size-3.5" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <Nav>
                    <Button variant="ghost" type="button" onClick={() => go(1)}>
                      <ArrowLeft aria-hidden /> {t("back")}
                    </Button>
                    <div className="flex flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center">
                      <Button
                        variant="ghost"
                        type="button"
                        loading={busy}
                        onClick={() => void finish(false)}
                      >
                        {t("invite.later")}
                      </Button>
                      <Button
                        size="lg"
                        type="button"
                        loading={busy}
                        onClick={() => void finish(true)}
                      >
                        {signedIn ? <Sparkles aria-hidden /> : <Mail aria-hidden />}
                        {draft.invitees.length > 0 || inviteText.trim()
                          ? t("invite.createAndInvite")
                          : t("invite.create")}
                      </Button>
                    </div>
                  </Nav>
                </form>
              )}
            </motion.div>
          </AnimatePresence>
        </CardContent>
      </Card>
    </div>
  );
}

function StepTitle({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h2 className="text-xl font-semibold tracking-tight text-balance">{title}</h2>
      <p className="text-sm text-pretty text-muted-foreground">{body}</p>
    </div>
  );
}

function Nav({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-1 flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between [&>:only-child]:sm:ml-auto">
      {children}
    </div>
  );
}
