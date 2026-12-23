import type { KnownApp, Profile } from '@deskpulse/shared/focus';

import { DeleteProfileDialog } from './delete-profile-dialog.js';
import type { FocusMutations } from './mutations.js';
import { ProfileDialog } from './profile-dialog.js';

/** What the user is doing with a profile; at most one dialog is open. */
export type ProfileTask =
  | { readonly kind: 'edit'; readonly profile: Profile | undefined }
  | { readonly kind: 'delete'; readonly profile: Profile };

interface ProfileDialogsProps {
  readonly task: ProfileTask | undefined;
  readonly profiles: readonly Profile[];
  readonly knownApps: readonly KnownApp[];
  readonly mutations: FocusMutations;
  readonly onChange: (task: ProfileTask | undefined) => void;
}

/**
 * The add, edit and delete dialogs. The page holds them, not the widget, so that the grid's
 * drag and keyboard handling never sees what happens inside them.
 */
export function ProfileDialogs({
  task,
  profiles,
  knownApps,
  mutations,
  onChange,
}: ProfileDialogsProps): React.JSX.Element | null {
  const close = (): void => onChange(undefined);
  if (task === undefined) {
    return null;
  }
  if (task.kind === 'delete') {
    return (
      <DeleteProfileDialog
        name={task.profile.name}
        deleting={mutations.deleteProfile.isPending}
        onClose={close}
        onConfirm={(): void =>
          mutations.deleteProfile.mutate(task.profile.id, { onSuccess: close })
        }
      />
    );
  }
  const { profile } = task;
  return (
    <ProfileDialog
      profile={profile}
      profiles={profiles}
      knownApps={knownApps}
      saving={mutations.createProfile.isPending || mutations.updateProfile.isPending}
      onClose={close}
      onDelete={
        profile === undefined ? undefined : (): void => onChange({ kind: 'delete', profile })
      }
      onSave={(body): void => {
        if (profile === undefined) {
          mutations.createProfile.mutate(body, { onSuccess: close });
          return;
        }
        mutations.updateProfile.mutate({ id: profile.id, body }, { onSuccess: close });
      }}
    />
  );
}
