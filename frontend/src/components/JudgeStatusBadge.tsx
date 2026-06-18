import type { JudgeStatus } from '../types';
import { STATUS_TEXT, STATUS_COLOR } from '../types';

interface Props {
  status: JudgeStatus;
  size?: 'sm' | 'md';
}

export default function JudgeStatusBadge({ status, size = 'md' }: Props) {
  const color = STATUS_COLOR[status];
  const padding = size === 'sm' ? '1px 8px' : '2px 10px';
  const fontSize = size === 'sm' ? 11 : 12;

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding,
        borderRadius: 12,
        fontSize,
        fontWeight: 600,
        background: color + '22',
        color: color,
        whiteSpace: 'nowrap',
      }}
    >
      {STATUS_TEXT[status]}
    </span>
  );
}
