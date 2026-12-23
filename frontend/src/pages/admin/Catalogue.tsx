import { useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import type { DeskProps, Film } from '../AdminDashboard';
import { apiRequest } from '../../api/client';

export function Catalogue({movies,refresh}: DeskProps) {
  const [version, resetForm] = useState(0);
  const [query,setQuery] = useState('');
  const [edit,setEdit] = useState<Film>();
  const [busy,setBusy] = useState(false);
  const [feedback,setFeedback] = useState('');
  function choose(movie?:Film) {
    resetForm(v=>v+1);
    setEdit(movie);
    setFeedback('');
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const body = new FormData(form);
    if (edit) body.set('isActive',String(body.has('isActive')));
    if (!body.get('posterUrl')) body.delete('posterUrl');
    const file = body.get('poster');
    if (file instanceof File && !file.size) body.delete('poster');
    setBusy(true);
    setFeedback('');
    const res = await apiRequest(edit ? '/movies/'+edit.id : '/movies',{method:edit?'PUT':'POST',body});
    setBusy(false);
    if (!res.success) return setFeedback(res.error?.message || 'Could not save movie.');
    setFeedback(edit ? 'Changes saved.' : 'Movie added.');
    resetForm(v=>v+1);
    setEdit(undefined);
    refresh();
  }
  async function remove() {
    if (!edit || !window.confirm('Delete '+edit.title+'? Movies with existing shows may be deactivated instead.')) return;
    setBusy(true);
    const res = await apiRequest<{message:string}>('/movies/'+edit.id,{method:'DELETE'});
    setBusy(false);
    if (!res.success) return setFeedback(res.error?.message || 'Could not remove movie.');
    setFeedback(res.data?.message || 'Catalogue updated.');
    setEdit(undefined);
    refresh();
  }
  const results = movies.filter(m=>m.title.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="desk-columns">
    <aside><h2>Movies</h2>
      <input aria-label="Find a movie" type="search" placeholder="Find a movie" value={query} onChange={e=>setQuery(e.target.value)}/>
      <button disabled={busy} onClick={()=>choose()}><Plus size={16}/>New movie</button>
      <div className="desk-list">
        {!results.length && <p>No movies found.</p>}
        {results.map(m=><button disabled={busy} key={m.id} aria-label={'Edit '+m.title} aria-pressed={edit?.id===m.id} onClick={()=>choose(m)}>
          <strong>{m.title}</strong><span>{m.isActive?'Active':'Inactive'} · {m.durationMin} min · {m.shows.length} upcoming</span>
        </button>)}
      </div>
    </aside>
    <section>
      <h2>{edit?'Edit movie':'Add movie'}</h2>
      <form key={version + (edit?.id ?? 'new')} onSubmit={save}><fieldset disabled={busy}>
        <label>Movie title<input required name="title" defaultValue={edit?.title}/></label>
        <label>Description<textarea required name="description" rows={3} defaultValue={edit?.description}/></label>
        <div className="desk-line">
          <label>Minutes<input required type="number" name="durationMin" min="1" defaultValue={edit?.durationMin}/></label>
          <label>Language<input required name="language" defaultValue={edit?.language ?? 'English'}/></label>
          <label>Rating<input required name="rating" defaultValue={edit?.rating ?? 'UA'}/></label>
        </div>
        <Poster initial={edit?.posterUrl ?? ''}/>
        {edit && <label><span><input type="checkbox" name="isActive" defaultChecked={edit.isActive}/> Active in catalogue</span></label>}
        <div className="desk-actions">
          <button className="accent">{busy?'Saving…':edit?'Save changes':'Add movie'}</button>
          {edit && <button className="danger" type="button" onClick={remove}>Delete movie</button>}
        </div>
      </fieldset></form>
      <p role="status">{feedback}</p>
    </section>
  </div>;
}

const AVATAR_PRESETS = [
    { label: 'Sci-Fi / Space', url: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=800' },
    { label: 'Deep Cosmos', url: 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?w=800' },
    { label: 'Gotham Dark', url: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=800' },
    { label: 'Action Neon', url: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800' },
    { label: 'Cinema Reel', url: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=800' },
  ];

function Poster({initial}: {initial:string}) {
  const [url,setUrl] = useState(initial);
  const [preview,setPreview] = useState('');
  useEffect(()=>()=>{ if (preview) URL.revokeObjectURL(preview); },[preview]);
  return <>
    <label>Poster URL<input type="url" list="artwork" name="posterUrl" value={url} onChange={e=>setUrl(e.target.value)}/></label>
    <datalist id="artwork">{AVATAR_PRESETS.map(p=><option key={p.url} value={p.url}>{p.label}</option>)}</datalist>
    <label>Or upload a poster<input type="file" name="poster" accept="image/*" onChange={e=>{
      const file=e.target.files?.[0];
      setPreview(file ? URL.createObjectURL(file) : '');
    }}/></label>
    {(preview || /^https?:\/\//.test(url)) && <img width={84} alt="Poster preview" src={preview || url} referrerPolicy="no-referrer"/>}
  </>;
}
