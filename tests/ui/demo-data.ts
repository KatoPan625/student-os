import type {StudentData} from '../../src/lib/types';
import {localDateKey,toUtc} from '../../src/lib/study';

/** Realistic sample week around "now" for screenshots: open any fixture view with ?demo. */
export function demoData(now=Date.now()):StudentData {
  const user_id='fixture-owner',created_at=new Date(now-40*86400000).toISOString();
  const day=(offset:number,time:string)=>toUtc(`${localDateKey(new Date(now+offset*86400000).toISOString())}T${time}`);
  const id=(group:string,index:number)=>`${group.repeat(8)}-${group.repeat(4)}-4${group.repeat(3)}-8${group.repeat(3)}-${String(index).padStart(12,'0')}`;
  const subjects=[['Cơ sở dữ liệu','IT3090','#6d28d9'],['Mạng máy tính','IT3080','#0f766e'],['Tiếng Anh học thuật','FL2016','#b45309'],['Xác suất thống kê','MI2020','#1d4ed8']]
    .map(([name,code,color],index)=>({id:id('1',index),user_id,name,code,color,created_at}));
  const tasks=([[0,'Thiết kế lược đồ quan hệ cho hệ thống thư viện','high','doing',1,'21:00','- Chuẩn hóa về 3NF\n- Vẽ sơ đồ bằng draw.io'],[1,'Báo cáo bài lab định tuyến OSPF','normal','todo',2,'23:59',''],[3,'Bài tập chương 4: biến ngẫu nhiên liên tục','normal','todo',-1,'17:00',''],
    [2,'Viết đoạn văn 250 từ về bảo vệ môi trường','low','todo',4,'20:00',''],[0,'Bài tập chuẩn hóa 3NF','normal','todo',0,'23:00',''],[1,'Đọc chương 5: tầng giao vận','low','done',-3,'22:00',''],[3,'Quiz tuần 12','normal','done',-5,'10:00','']] as const)
    .map(([subject,title,priority,status,offset,time,description],index)=>({id:id('a',index),user_id,subject_id:subjects[subject].id,title,description:description||null,due_at:day(offset,time),status,priority,created_at}));
  const classSessions=([[0,0,'07:30','09:30','Phòng A203'],[1,0,'13:00','15:15','Phòng B501'],[2,0,'18:30','20:00','Trực tuyến'],[3,1,'09:45','11:30','Phòng D3-201'],[0,2,'07:30','09:30','Phòng A203'],[1,7,'13:00','15:15','Phòng B501'],[1,14,'13:00','15:15','Phòng B501'],[2,3,'18:30','20:00','Trực tuyến']] as const)
    .map(([subject,offset,start,end,location],index)=>({id:id('c',index),user_id,subject_id:subjects[subject].id,starts_at:day(offset,start),ends_at:day(offset,end),location,created_at}));
  const focusSessions=([[0,0,'06:10',25],[0,-1,'20:00',50],[1,-1,'21:00',25],[3,-2,'19:30',50],[0,-3,'20:15',50],[0,-3,'21:15',25],[2,-5,'08:00',25],[1,-6,'20:00',50],[3,-8,'20:00',50]] as const)
    .map(([subject,offset,time,minutes],index)=>({id:id('d',index),user_id,subject_id:subjects[subject].id,started_at:day(offset,time),minutes,created_at}));
  return {subjects,tasks,classSessions,focusSessions};
}
