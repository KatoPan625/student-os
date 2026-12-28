export function useRouter() {return {refresh(){ /* Fixture does not read production data. */ }};}
export function usePathname() {return location.pathname==='/'?'/dashboard':location.pathname;}
