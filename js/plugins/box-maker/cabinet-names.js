export const CABINET_NAMES=Object.freeze({base:'櫃底板',left:'櫃左側板',right:'櫃右側板',shelf:'櫃中層板',top:'櫃頂板'});
export const RACK_NAMES=Object.freeze({base:'架底板',left:'架左側板',right:'架右側板',back:'架背板',carrier:'盒用托板',tray:'工具托板'});
export const SHELL_NAMES=Object.freeze({base:'底板',left:'左側板',right:'右側板',top:'頂板',back:'背板',shelf1:'層板 1',shelf2:'層板 2',shelf3:'層板 3',shelf4:'層板 4',shelf5:'層板 5',...Object.fromEntries([1,2,3,4,5,6].flatMap(i=>[1,2].map(j=>[`wall${i}${j}`,`第 ${i} 層隔板 ${j}`])))});
