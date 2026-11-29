"use client";

import { MailPlus, Send, UserMinus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import {
  addMemberAction,
  removeMemberAction,
  renameTeamAction,
  resendInviteAction,
} from "@/app/t/[teamId]/actions";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { teamInitials } from "@/lib/brand";
import { isEmail } from "@/lib/data/invitees";
import type { MemberSummary } from "@/lib/data/types";
import { LIMITS } from "@/lib/types";
import { Field, TextInput } from "@/components/ui/fields";

export function SettingsPanel({
  teamId,
  teamName,
  members,
  meId,
}: {
  teamId: string;
  teamName: string;
  members: MemberSummary[];
  meId: string | null;
}) {
  const t = useTranslations("team.settings");
  const te = useTranslations("team");
  const tc = useTranslations("common");
  const router = useRouter();

  const [name, setName] = React.useState(teamName);
  const [renaming, setRenaming] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newEmail, setNewEmail] = React.useState("");
  const [addError, setAddError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [removing, setRemoving] = React.useState<MemberSummary | null>(null);

  const initials = teamInitials(members.map((m) => m.name));
  const full = members.length >= LIMITS.maxMembers;

  const rename = async (e: React.FormEvent) => {
    e.preventDefault();
    setRenaming(true);
    const res = await renameTeamAction({ teamId, name });
    setRenaming(false);
    if (res.ok) {
      toast.success(t("renamed"));
      router.refresh();
    } else toast.error(te(`errors.${res.error}`));
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !isEmail(newEmail.trim())) return setAddError(t("addInvalid"));
    setAdding(true);
    setAddError(null);
    const res = await addMemberAction({ teamId, name: newName, email: newEmail });
    setAdding(false);
    if (!res.ok) return setAddError(te(`errors.${res.error}`));
    toast.success(t("added", { name: newName.trim() }));
    if (!res.data.emailed) toast.warning(t("notEmailed", { name: newName.trim() }));
    setNewName("");
    setNewEmail("");
    router.refresh();
  };

  const resend = async (m: MemberSummary) => {
    setBusyId(m.id);
    const res = await resendInviteAction({ teamId, memberId: m.id });
    setBusyId(null);
    if (res.ok && res.data.emailed) toast.success(t("resent", { name: m.name }));
    else if (res.ok) toast.warning(t("notEmailed", { name: m.name }));
    else toast.error(te(`errors.${res.error}`));
  };

  const remove = async () => {
    if (!removing) return;
    setBusyId(removing.id);
    const res = await removeMemberAction({ teamId, memberId: removing.id });
    setBusyId(null);
    if (res.ok) {
      toast(t("removed", { name: removing.name }));
      setRemoving(null);
      router.refresh();
    } else toast.error(te(`errors.${res.error}`));
  };

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <Card className="p-5">
        <form onSubmit={rename} className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <Field label={t("teamName")} className="flex-1">
            {(p) => (
              <TextInput
                {...p}
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
          <Button
            type="submit"
            size="lg"
            variant="soft"
            loading={renaming}
            disabled={!name.trim() || name.trim() === teamName}
          >
            {tc("save")}
          </Button>
        </form>
      </Card>

      <Card>
        <div className="flex flex-col gap-1 p-5 pb-3">
          <h2 className="text-lg font-semibold tracking-tight">{t("people")}</h2>
          <p className="text-sm text-muted-foreground">{t("peopleBody")}</p>
        </div>
        <ul className="divide-y divide-hairline" data-testid="member-list">
          {members.map((m, i) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
              <Avatar person={{ name: m.name, color: m.color, initials: initials[i] }} />
              <div className="flex min-w-36 flex-1 flex-col">
                <span className="truncate text-[15px] font-medium">
                  {m.name}
                  {m.id === meId ? (
                    <span className="ml-1.5 text-muted-foreground">({t("you")})</span>
                  ) : null}
                </span>
                <span className="truncate text-xs text-muted-foreground">{m.email}</span>
              </div>
              {!m.user_id ? <Chip variant="warning">{t("invited")}</Chip> : null}
              {!m.user_id ? (
                <Button
                  size="sm"
                  variant="outline"
                  loading={busyId === m.id}
                  onClick={() => void resend(m)}
                >
                  <Send aria-hidden /> {t("resend")}
                </Button>
              ) : null}
              {m.id !== meId ? (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("removeAria", { name: m.name })}
                  onClick={() => setRemoving(m)}
                >
                  <UserMinus aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        <form
          onSubmit={add}
          className="flex flex-col gap-3 border-t border-hairline p-5"
          noValidate
        >
          <p className="flex items-center gap-2 text-sm font-medium">
            <MailPlus className="size-4 text-muted-foreground" aria-hidden /> {t("addTitle")}
          </p>
          <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end">
            <Field label={t("addName")}>
              {(p) => (
                <TextInput
                  {...p}
                  value={newName}
                  maxLength={60}
                  onChange={(e) => setNewName(e.target.value)}
                />
              )}
            </Field>
            <Field label={t("addEmail")} error={addError}>
              {(p) => (
                <TextInput
                  {...p}
                  type="email"
                  inputMode="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                />
              )}
            </Field>
            <Button type="submit" size="lg" variant="soft" loading={adding} disabled={full}>
              {t("addButton")}
            </Button>
          </div>
          {full ? <p className="text-xs text-muted-foreground">{t("full")}</p> : null}
        </form>
      </Card>

      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent closeLabel={tc("close")}>
          <DialogHeader>
            <DialogTitle>{t("removeTitle", { name: removing?.name ?? "" })}</DialogTitle>
            <DialogDescription>{t("removeBody", { name: removing?.name ?? "" })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              {tc("cancel")}
            </Button>
            <Button
              variant="destructive"
              loading={busyId === removing?.id}
              onClick={() => void remove()}
            >
              {t("removeConfirm", { name: removing?.name ?? "" })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
