// Datová vrstva: pro Supabase stačí přepsat load() a save().
const Store={
 KEY:'flidr-v1',
 async load(){const r=localStorage.getItem(this.KEY);return r?JSON.parse(r):null},
 async save(data){localStorage.setItem(this.KEY,JSON.stringify(data))}
};
