import { subjectVars } from '@/lib/colors';

const DAYS: [label: string, blocks: [name: string, room: string, from: number, to: number, color: string][], due?: [title: string, time: string, color: string]][] = [
  ['Thứ 2', [['Cơ sở dữ liệu', 'A203', 7.5, 9.5, '#1d4ed8'], ['Mạng máy tính', 'B501', 13, 15.25, '#15803d']]],
  ['Thứ 3', [['Xác suất', 'D3-201', 9.75, 11.5, '#b45309']], ['Báo cáo lab OSPF', '23:00', '#15803d']],
  ['Thứ 4', [['Cơ sở dữ liệu', 'A203', 7.5, 9.5, '#1d4ed8'], ['Tiếng Anh', 'Trực tuyến', 18, 19.5, '#be185d']]],
  ['Thứ 5', [['Xác suất', 'D3-201', 13, 15, '#b45309']], ['Bài tập chương 4', '17:00', '#b45309']],
  ['Thứ 6', [['Mạng máy tính', 'B501', 9.75, 12, '#15803d']], ['Đoạn văn 250 từ', '20:00', '#be185d']],
];

/** What the app looks like, shown beside the sign-in form. Decorative, so hidden from assistive technology. */
export function SampleWeek() {
  return (
    <div className="week sample-week" style={{ '--from': 7, '--span': 13 } as React.CSSProperties} aria-hidden="true">
      {DAYS.map(([label, blocks, due]) => (
        <div key={label} className="week-day">
          <p className="week-label">{label}</p>
          <div className="week-column">
            {blocks.map(([name, room, from, to, color]) => (
              <div key={name} className="week-block" style={{ ...subjectVars(color), '--at': from, '--to': to, '--lane': 0, '--lanes': 1 } as React.CSSProperties}>
                <b>{name}</b><span>{room}</span>
              </div>
            ))}
          </div>
          <div className="week-due">
            {due && <div className="sample-due" style={subjectVars(due[2])}>{due[0]}<span className="meta">{due[1]}</span></div>}
          </div>
        </div>
      ))}
    </div>
  );
}
