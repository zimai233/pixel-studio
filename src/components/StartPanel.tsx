import { useState, type ReactNode } from 'react';
import { UploadCloud, ChevronRight, ShieldCheck } from 'lucide-react';

interface Props {
  title: string;
  steps: string[];
  onFiles: (files: FileList) => void;
  multiple?: boolean;
  paste?: boolean;
  children?: ReactNode;
}
export function StartPanel({title,steps,onFiles,multiple,paste,children}: Props) {
  const [error,setError] = useState('');
  const accept = (files:FileList) => {
    if (!files.length) return;
    if (!Array.from(files).every(f=>f.type.startsWith('image/'))) return setError('请选择图片文件');
    if (!multiple && files.length>1) return setError('当前模式一次处理一张图片');
    setError('');
    onFiles(files);
  };
  return <section className="welcome" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();accept(e.dataTransfer.files)}}>
    <h1>{title}</h1>
    <ol>{steps.map((s,i)=><li key={s}>{i>0 && <ChevronRight size={14}/>}{s}</li>)}</ol>
    <div className="drop-card">
      {children && <div className="choices">{children}</div>}
      <label>
        <span className="art" aria-hidden="true"><i/><i/><i/></span>
        <strong className="btn-tactile-primary"><UploadCloud size={19}/>选择图片</strong>
        <span>也可以拖放图片到这里{paste?'，或按 Ctrl + V 粘贴':''}</span>
        <input className="sr-only" type="file" accept="image/*" multiple={multiple} onChange={e=>{if(e.target.files)accept(e.target.files);e.target.value=''}}/>
      </label>
      {error && <p role="alert">{error}</p>}
    </div>
    <small><ShieldCheck size={15}/>图片在浏览器内处理，文件保留在本机</small>
  </section>
}
