const pad = (v: number) => {
    return v < 10 ? '0' + v.toString() : v.toString();
};

export const formatTime = (seconds: number): string => {
    const total = Math.max(0, Math.floor(seconds));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;

    return `${pad(h)}:${pad(m)}:${pad(s)}`;
};

export const parseTime = (time: string): number => {
    if (!time || time === 'NOT_IMPLEMENTED') {
        return 0;
    }

    const parts = time.split(':').map(Number);
    if (parts.length < 2 || parts.some((part) => Number.isNaN(part))) {
        return 0;
    }

    const [h = 0, m = 0, s = 0] = parts;
    return h * 3600 + m * 60 + s;
};
