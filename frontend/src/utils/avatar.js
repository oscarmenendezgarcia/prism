/** Deterministic gradient and initials from a name. */
const AVATAR_GRADIENTS = [
    'from-indigo-500 to-purple-600',
    'from-emerald-500 to-teal-600',
    'from-orange-400 to-pink-500',
    'from-yellow-400 to-orange-500',
    'from-sky-400 to-blue-600',
    'from-rose-500 to-pink-600',
    'from-violet-500 to-indigo-600',
    'from-green-400 to-emerald-600',
];
export function getInitials(name) {
    const parts = name.trim().split(/[\s\-_]+/);
    if (parts.length >= 2)
        return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
}
export function getGradient(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++)
        hash = name.charCodeAt(i) + ((hash << 5) - hash);
    return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}
