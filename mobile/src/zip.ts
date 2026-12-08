const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
export function crc32(bytes:Uint8Array){let n=0xffffffff;for(const byte of bytes)n=crcTable[(n^byte)&255]^(n>>>8);return(n^0xffffffff)>>>0;}
export async function writeZip(entries:{name:string;size:number;read:()=>Promise<Uint8Array>}[],write:(bytes:Uint8Array)=>void){
  if(entries.length>2001||entries.reduce((sum,file)=>sum+file.size,0)>64*1024*1024)throw Error('Paczka przekracza 64 MB.');
  const central:Uint8Array[]=[];let offset=0,centralSize=0;
  for(const entry of entries){
    if(!/^[a-zA-Z0-9_.-]+$/.test(entry.name))throw Error('Niedozwolona nazwa pliku.');
    const bytes=await entry.read();if(bytes.length!==entry.size)throw Error('Rozmiar pliku zmienil sie podczas eksportu.');
    const name=Uint8Array.from([...entry.name].map(char=>char.charCodeAt(0))),crc=crc32(bytes),header=new Uint8Array(30+name.length),v=new DataView(header.buffer);
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,bytes.length,true);v.setUint32(22,bytes.length,true);v.setUint16(26,name.length,true);header.set(name,30);write(header);write(bytes);
    const item=new Uint8Array(46+name.length),c=new DataView(item.buffer);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(14,33,true);c.setUint32(16,crc,true);c.setUint32(20,bytes.length,true);c.setUint32(24,bytes.length,true);c.setUint16(28,name.length,true);c.setUint32(42,offset,true);item.set(name,46);central.push(item);centralSize+=item.length;offset+=header.length+bytes.length;
  }
  central.forEach(write);
  const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);write(end);
}
