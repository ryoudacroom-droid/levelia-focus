// Monotonic time only. Calendar scheduling continues independently.
export class Presentation {
  private started?: number;
  private elapsed = 0;
  private revealedAt?: number;
  private expired = false;
  private locked = false;
  constructor(private now = () => performance.now(),saved?:{total:number;recall:number;revealed:boolean}) {
    this.elapsed=saved?.total??0;
    if(saved?.revealed)this.revealedAt=saved.recall;
  }
  resume() {
    if (!this.locked && this.started === undefined) this.started = this.now();
  }
  pause() {
    if (this.started !== undefined) this.elapsed += Math.max(0,this.now()-this.started);
    this.started = undefined;
  }
  get running() { return this.started !== undefined; }
  get revealed() { return this.revealedAt !== undefined; }
  get times() {
    const total = Math.round(this.elapsed + (this.started === undefined ? 0 : Math.max(0,this.now()-this.started)));
    return { total, recall:this.revealedAt ?? total };
  }
  expire(auto:boolean) {
    if (!this.running || this.expired || this.revealed || this.times.recall < 60000) return false;
    this.expired = true;
    if (auto) {
      this.revealedAt=60000;
      this.pause();
      this.locked=true;
    }
    return auto;
  }
  reveal() {
    if (!this.running || this.revealed) return false;
    this.revealedAt=this.times.total;
    return true;
  }
  submit() {
    if (!this.running || !this.revealed || this.locked) return false;
    this.pause();
    this.locked=true;
    return true;
  }
  retry() { this.locked=false; this.resume(); }
}

export function shortcut(e:KeyboardEvent, revealed:boolean) {
  if(e.repeat || e.isComposing || e.altKey || e.shiftKey ||
    (e.target as HTMLElement)?.closest?.("input,textarea,select,audio,[contenteditable=true]"))return;
  if(e.ctrlKey || e.metaKey)return e.key.toLowerCase()==="z"?"undo":undefined;
  if(e.key.toLowerCase()==="e")return "edit";
  if(e.code==="Space" || e.key===" ") {
    if((e.target as HTMLElement)?.closest?.("button:not([data-reveal])"))return;
    return revealed?3:"reveal";
  }
  if(revealed && /^[1-4]$/.test(e.key))return Number(e.key);
}
