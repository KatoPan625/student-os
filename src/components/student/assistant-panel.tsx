'use client';
import {useEffect,useImperativeHandle,useRef,useState,type Ref} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {sendAssistantMessage} from '@/app/(student)/assistant-actions';
import type {AssistantMessage,AssistantState} from '@/lib/types';
import {LoadingIndicator} from './loading-indicator';

type Message=AssistantMessage&{created?:AssistantState['created']};
type Request={requestId:string;messages:AssistantMessage[]};
export type AssistantHandle={ask:(text:string)=>void};

export function AssistantPanel({ref}:{ref?:Ref<AssistantHandle>}) {
  const [open,setOpen]=useState(false);
  const [messages,setMessages]=useState<Message[]>([]);
  const [draft,setDraft]=useState('');
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  const [lastRequest,setLastRequest]=useState<Request|null>(null);
  const busy=useRef(false);
  const launcher=useRef<HTMLButtonElement>(null);
  const input=useRef<HTMLTextAreaElement>(null);
  const panel=useRef<HTMLElement>(null);
  const log=useRef<HTMLDivElement>(null);
  const router=useRouter();
  // The input is disabled while a request runs, so focus goes to the panel then.
  useEffect(()=>{if(open)(busy.current?panel:input).current?.focus({preventScroll:true});},[open]);
  useEffect(()=>{log.current?.scrollTo({top:log.current.scrollHeight});},[messages,pending,error,open]);
  const close=()=>{setOpen(false);launcher.current?.focus();};

  async function send(request:Request,retry=false) {
    if(busy.current)return;
    busy.current=true;setPending(true);setError('');setLastRequest(request);
    if(!retry)setMessages(previous=>[...previous,{role:'user',text:request.messages.at(-1)!.text}].slice(-7) as Message[]);
    try {
      const result=await sendAssistantMessage(request);
      if(!result.ok){setError(result.message);return;}
      setMessages(previous=>[...previous,{role:'assistant',text:result.message,created:result.created}].slice(-8) as Message[]);
      setDraft(current=>current.trim()===request.messages.at(-1)?.text?'':current);
      setLastRequest(null);
      if(result.created)router.refresh();
    } catch {setError('Kết nối bị gián đoạn. Dùng Thử lại với cùng yêu cầu để kiểm tra lần lưu trước.');}
    finally {busy.current=false;setPending(false);}
  }
  // The same text after an error keeps its request id, so what was already saved is not added twice.
  const compose=(text:string)=>error&&text===lastRequest?.messages.at(-1)?.text?send(lastRequest,true):send({requestId:crypto.randomUUID(),messages:[...messages.slice(-6).map(({role,text})=>({role,text})),{role:'user',text}]});
  useImperativeHandle(ref,()=>({ask(text) {
    setOpen(true);
    panel.current?.focus({preventScroll:true});
    if(busy.current)setDraft(current=>!current.trim()||current.trim()===lastRequest?.messages.at(-1)?.text?text:`${current}\n${text}`);
    else void compose(text);
  }}));
  function submit() {
    const text=draft.trim();
    if(!text||busy.current)return;
    void compose(text);
  }

  return <>
    <button ref={launcher} className="top-link" type="button" aria-expanded={open} aria-controls="student-assistant" onClick={()=>open?close():setOpen(true)}>
      Hỏi trợ lý
    </button>
    {open&&<section ref={panel} tabIndex={-1} id="student-assistant" className="assistant-panel" role="dialog" aria-labelledby="assistant-title" onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}}}>
      <header className="assistant-header"><h2 id="assistant-title">Trợ lý học tập</h2><button type="button" className="link" onClick={close}>Đóng</button></header>
      <p className="assistant-privacy">Tin nhắn, tên/mã môn và lịch 14 ngày tới được gửi tới Gemini. Hỏi “Tuần này có gì?” hoặc thêm một lịch/deadline mỗi lượt.</p>
      <div ref={log} className="assistant-messages" role="log" aria-label="Hội thoại với trợ lý" aria-live="polite" aria-busy={pending}>
        {messages.length===0&&<div className="assistant-message assistant"><p>Bạn muốn thêm lịch học hay deadline? Hãy ghi rõ môn, ngày và giờ.</p><p>Ví dụ: “Thêm buổi học Toán ngày mai từ 8h đến 10h ở B203”.</p></div>}
        {messages.map((message,index)=><div key={index} className={`assistant-message ${message.role}`}><span className="sr-only">{message.role==='user'?'Bạn: ':'Trợ lý: '}</span><p>{message.text}</p>{message.created&&<div className="assistant-result"><Link href={message.created.entity==='task'?'/tasks':'/calendar'}>Xem {message.created.entity==='task'?'bài tập':'lịch học'}</Link></div>}</div>)}
        {pending&&<LoadingIndicator compact label="Đang xử lý yêu cầu…"/>}
        {error&&<div className="assistant-error"><p role="alert">{error}</p>{lastRequest&&<button type="button" className="btn" disabled={pending} onClick={()=>void send(lastRequest,true)}>Thử lại</button>}</div>}
      </div>
      <form className="assistant-composer" onSubmit={event=>{event.preventDefault();submit();}}>
        <label className="sr-only" htmlFor="assistant-input">Yêu cầu của bạn</label>
        <textarea ref={input} id="assistant-input" value={draft} onChange={event=>setDraft(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();submit();}}} maxLength={2000} rows={2} disabled={pending} placeholder="Thêm deadline Toán ngày mai 23h…" required/>
        <button className="btn btn-primary" type="submit" disabled={pending||!draft.trim()}>{pending?<LoadingIndicator compact label="Đang gửi…"/>:'Gửi'}</button>
      </form>
    </section>}
  </>;
}
