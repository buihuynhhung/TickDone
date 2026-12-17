import type { Profile } from "../types";

export function Avatar({ profile, size = 32 }: { profile: Profile | null; size?: number }) {
  const style = { width: size, height: size };
  if (profile?.avatar) {
    return <img className="avatar-img" src={profile.avatar} alt="" style={style} draggable={false} />;
  }
  const initial = profile?.emoji?.trim() ? profile.emoji : (profile?.name?.trim()?.[0] ?? "T").toUpperCase();
  return (
    <span className="avatar-fallback" style={{ ...style, fontSize: Math.round(size * 0.44) }} aria-hidden="true">
      {initial}
    </span>
  );
}
