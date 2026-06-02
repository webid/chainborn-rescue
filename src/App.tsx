import { useEffect, useState, useMemo } from 'react';
import { TezosToolkit } from '@taquito/taquito';
import { BeaconWallet, BeaconEvent } from '@taquito/beacon-wallet';
import { NetworkType } from '@ecadlabs/beacon-types';
import { Loader2, Wallet, LogOut, ShieldOff, Sword, Search, Layers, Image as ImageIcon, User, Paintbrush, ChevronDown } from 'lucide-react';
import { Toaster, toast } from 'react-hot-toast';

const CONTRACT_ADDRESS = 'KT1NfTMP9QSD5oH4LjXQ8Fuz89iTP1e8VWfB';
const BIGMAP_URL = 'https://api.tzkt.io/v1/bigmaps/256940/keys?limit=1000';
const OBJKT_API = 'https://data.objkt.com/v3/graphql';

interface TokenData {
  key: { nat: string; address: string; };
  value: {
    owner: string;
    token_id: string;
    token_address: string;
    suited: boolean;
    character?: { name: string; story: string; battle_ready: boolean; };
  };
}

interface ObjktHolder {
  address: string;
  alias: string | null;
  logo: string | null;
  tzdomain: string | null;
}

interface ObjktMetadata {
  token_id: string;
  fa_contract: string;
  name: string;
  display_uri: string;
  thumbnail_uri: string;
  creators: { holder: ObjktHolder }[];
  fa: { 
    name: string;
    creator?: ObjktHolder;
  };
}

export default function App() {
  const [tokens, setTokens] = useState<TokenData[]>([]);
  const [objktMeta, setObjktMeta] = useState<Record<string, ObjktMetadata>>({});
  const [holderMeta, setHolderMeta] = useState<Record<string, ObjktHolder>>({});
  const [address, setAddress] = useState<string | null>(null);
  const [fetching, setFetching] = useState(true);
  const [wallet, setWallet] = useState<BeaconWallet | null>(null);
  const [tezos, setTezos] = useState<TezosToolkit | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [walletMenuOpen, setWalletMenuOpen] = useState(false);

  // Filter/Sort State
  const [showUnsuited, setShowUnsuited] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [groupBy, setGroupBy] = useState<'NONE' | 'CONTRACT' | 'OWNER'>('NONE');
  const [viewMode, setViewMode] = useState<'ALL' | 'MINE'>('ALL');

  useEffect(() => {
    const tz = new TezosToolkit('https://tezos-mainnet.octez.io');
    const w = new BeaconWallet({
      name: 'Chainborn Rescue',
      preferredNetwork: NetworkType.MAINNET,
    });
    tz.setWalletProvider(w);
    setTezos(tz);
    setWallet(w);
    
    w.client.subscribeToEvent(BeaconEvent.ACTIVE_ACCOUNT_SET, (acc) => {
      if (acc) {
        setAddress(acc.address);
      } else {
        setAddress(null);
      }
    });

    fetchData();
  }, []);

  const fetchObjktMetadata = async (tokenList: { contract: string, id: string }[]) => {
    if (tokenList.length === 0) return {};
    
    const chunkSize = 100;
    const metaMap: Record<string, ObjktMetadata> = {};
    
    for (let i = 0; i < tokenList.length; i += chunkSize) {
      const chunk = tokenList.slice(i, i + chunkSize);
      const conditions = chunk.map(t => `{fa_contract: {_eq: "${t.contract}"}, token_id: {_eq: "${t.id}"}}`).join(', ');
      
      const query = `
        query GetTokens {
          token(where: {_or: [${conditions}]}) {
            token_id
            fa_contract
            name
            display_uri
            thumbnail_uri
            creators {
              holder {
                address
                alias
                logo
                tzdomain
              }
            }
            fa {
              name
              creator {
                address
                alias
                logo
                tzdomain
              }
            }
          }
        }
      `;
      
      try {
        const response = await fetch(OBJKT_API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query })
        });
        const data = await response.json();
        if (data.data?.token) {
          for (const t of data.data.token) {
            metaMap[`${t.fa_contract}_${t.token_id}`] = t;
          }
        }
      } catch (err) {
        console.error('Failed to fetch objkt metadata', err);
      }
    }
    
    return metaMap;
  };

  const fetchHoldersMetadata = async (addresses: string[]) => {
    if (addresses.length === 0) return {};
    
    const metaMap: Record<string, ObjktHolder> = {};
    const chunkSize = 100;
    
    for (let i = 0; i < addresses.length; i += chunkSize) {
      const chunk = addresses.slice(i, i + chunkSize);
      const query = `
        query GetHolders {
          holder(where: {address: {_in: ${JSON.stringify(chunk)}}}) {
            address
            alias
            logo
            tzdomain
          }
        }
      `;
      try {
        const response = await fetch(OBJKT_API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query })
        });
        const data = await response.json();
        if (data.data?.holder) {
          for (const h of data.data.holder) {
            metaMap[h.address] = h;
          }
        }
      } catch (err) {
        console.error('Failed to fetch holders metadata', err);
      }
    }
    
    return metaMap;
  };

  const fetchData = async () => {
    try {
      setFetching(true);
      
      // Fetch allowed collections and all bigmap keys in parallel
      const [storageRes, bigmapRes] = await Promise.all([
        fetch('https://api.tzkt.io/v1/contracts/KT1NfTMP9QSD5oH4LjXQ8Fuz89iTP1e8VWfB/storage'),
        fetch(BIGMAP_URL)
      ]);
      
      const storageData = await storageRes.json();
      const allowedCollections: string[] = storageData.collections || [];
      
      const rawTokens: TokenData[] = await bigmapRes.json();
      
      // Filter out tokens that do not belong to the allowed collections
      const validTokens = rawTokens.filter(t => allowedCollections.includes(t.key.address));
      
      setTokens(validTokens);

      // Extract unique tokens and owners for Objkt fetch
      const uniqueTokens = new Map<string, { contract: string, id: string }>();
      const uniqueOwners = new Set<string>();

      validTokens.forEach(t => {
        const key = `${t.key.address}_${t.key.nat}`;
        if (!uniqueTokens.has(key)) {
          uniqueTokens.set(key, { contract: t.key.address, id: t.key.nat });
        }
        if (t.value?.owner) {
          uniqueOwners.add(t.value.owner);
        }
      });
      
      const [metaMap, holdersMap] = await Promise.all([
        fetchObjktMetadata(Array.from(uniqueTokens.values())),
        fetchHoldersMetadata(Array.from(uniqueOwners))
      ]);
      
      setObjktMeta(metaMap);
      setHolderMeta(holdersMap);

    } catch (e) {
      console.error(e);
    } finally {
      setFetching(false);
    }
  };

  const connectWallet = async () => {
    if (!wallet) return;
    try {
      await wallet.requestPermissions();
      const address = await wallet.getPKH();
      setAddress(address);
    } catch (e) {
      console.error(e);
    }
  };

  const disconnectWallet = async () => {
    if (!wallet) return;
    await wallet.clearActiveAccount();
    setAddress(null);
  };

  const handleError = (e: any) => {
    console.error(e);
    const msg = e?.message || String(e);
    if (msg.toLowerCase().includes('aborted') || msg.toLowerCase().includes('rejected') || msg.toLowerCase().includes('cancel')) {
      toast.error('Transaction rejected by user');
    } else {
      toast.error('Transaction failed');
    }
  };

  const unsuitToken = async (nat: string, tokenAddress: string) => {
    if (!tezos) return;
    try {
      setActionLoading(nat);
      const contract = await tezos.wallet.at(CONTRACT_ADDRESS);
      const op = await contract.methodsObject.unsuit([
        tokenAddress,
        nat
      ]).send();
      
      await op.confirmation();
      await fetchData();
      toast.success('Successfully unsuited token!');
    } catch (e) {
      handleError(e);
    } finally {
      setActionLoading(null);
    }
  };

  const unsuitAll = async () => {
    if (!tezos || !address) return;
    const mySuited = tokens.filter(t => t.value?.owner === address && t.value?.suited);
    if (mySuited.length === 0) return;

    try {
      setActionLoading('ALL');
      const contract = await tezos.wallet.at(CONTRACT_ADDRESS);
      
      const batch = tezos.wallet.batch();
      mySuited.forEach(token => {
        batch.withContractCall(contract.methodsObject.unsuit([
          token.key.address,
          token.key.nat
        ]));
      });

      const op = await batch.send();
      await op.confirmation();
      await fetchData();
      toast.success('Successfully unsuited all tokens!');
    } catch (e) {
      handleError(e);
    } finally {
      setActionLoading(null);
    }
  };

  const resolveIpfs = (uri: string) => {
    if (!uri) return '';
    return uri.replace('ipfs://', 'https://ipfs.fileship.xyz/ipfs/');
  };

  const getHolderName = (h: ObjktHolder | undefined, defaultAddr: string) => {
    if (h?.alias) return h.alias;
    if (h?.tzdomain) return h.tzdomain;
    if (defaultAddr) return `${defaultAddr.slice(0, 5)}...${defaultAddr.slice(-4)}`;
    return 'Unknown';
  };

  const filteredAndGroupedTokens = useMemo(() => {
    // 1. Filter
    let filtered = tokens.filter(t => showUnsuited || t.value?.suited);

    if (viewMode === 'MINE' && address) {
      filtered = filtered.filter(t => t.value?.owner === address);
    }

    if (searchQuery.trim() !== '') {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(t => {
        const id = t.key.nat;
        const addr = t.key.address;
        const owner = t.value?.owner || '';
        
        const meta = objktMeta[`${addr}_${id}`];
        
        const idStr = id.toLowerCase();
        const contractStr = addr.toLowerCase();
        const ownerStr = owner.toLowerCase();
        const charName = t.value?.character?.name?.toLowerCase() || '';
        
        const objktName = meta?.name?.toLowerCase() || '';
        const faName = meta?.fa?.name?.toLowerCase() || '';
        const tokenCreator = meta?.creators?.[0]?.holder;
        const faCreator = meta?.fa?.creator;

        const ownerMeta = holderMeta[owner];
        const ownerName = getHolderName(ownerMeta, owner).toLowerCase();
        const tCreatorName = getHolderName(tokenCreator, '').toLowerCase();
        const fCreatorName = getHolderName(faCreator, '').toLowerCase();
        
        const tCreatorAddress = tokenCreator?.address?.toLowerCase() || '';
        const fCreatorAddress = faCreator?.address?.toLowerCase() || '';

        return idStr.includes(query) ||
               contractStr.includes(query) ||
               ownerStr.includes(query) ||
               ownerName.includes(query) ||
               charName.includes(query) ||
               objktName.includes(query) ||
               faName.includes(query) ||
               tCreatorName.includes(query) ||
               fCreatorName.includes(query) ||
               tCreatorAddress.includes(query) ||
               fCreatorAddress.includes(query);
      });
    }

    // 2. Sort by ID ascending before grouping
    filtered.sort((a, b) => parseInt(a.key.nat) - parseInt(b.key.nat));

    // 3. Group
    if (groupBy === 'NONE') {
      return [{ groupName: 'All Tokens', items: filtered, creator: undefined, contract: undefined }];
    }

    const groups: Record<string, { groupName: string, items: TokenData[], creator?: ObjktHolder, contract?: string }> = {};
    filtered.forEach(t => {
      let mapKey = 'Unknown';
      let displayName = 'Unknown';
      let creator: ObjktHolder | undefined;
      let contract: string | undefined;

      if (groupBy === 'CONTRACT') {
        const meta = objktMeta[`${t.key.address}_${t.key.nat}`];
        const faName = meta?.fa?.name;
        const addr = t.key.address;
        mapKey = addr;
        displayName = faName || `${addr.slice(0, 6)}...${addr.slice(-4)}`;
        creator = meta?.fa?.creator || meta?.creators?.[0]?.holder;
        contract = addr;
      } else if (groupBy === 'OWNER') {
        const ownerMeta = holderMeta[t.value?.owner];
        mapKey = t.value?.owner || 'Unknown';
        displayName = getHolderName(ownerMeta, t.value?.owner);
      }
      
      if (!groups[mapKey]) groups[mapKey] = { groupName: displayName, items: [], creator, contract };
      groups[mapKey].items.push(t);
    });

    return Object.values(groups).sort((a, b) => a.groupName.localeCompare(b.groupName));

  }, [tokens, showUnsuited, searchQuery, groupBy, viewMode, address, objktMeta, holderMeta]);

  const renderTokenCard = (token: TokenData, i: number) => {
    const id = token.key.nat;
    const addr = token.key.address;
    const isSuited = token.value?.suited;
    const isMine = token.value?.owner === address;
    const meta = objktMeta[`${addr}_${id}`];
    
    const title = meta?.name || token.value?.character?.name || 'Unknown Character';
    const collectionName = meta?.fa?.name || addr.slice(0, 8) + '...';
    const imageUri = resolveIpfs(meta?.thumbnail_uri || meta?.display_uri || '');
    
    const ownerMeta = holderMeta[token.value?.owner];
    const ownerName = getHolderName(ownerMeta, token.value?.owner);
    const ownerLogo = resolveIpfs(ownerMeta?.logo || '');

    const creatorMeta = meta?.creators?.[0]?.holder || meta?.fa?.creator;
    const creatorName = creatorMeta ? getHolderName(creatorMeta, creatorMeta.address) : null;
    const creatorLogo = resolveIpfs(creatorMeta?.logo || '');

    return (
      <div key={`${id}-${i}`} className="nft-card">
        <a href={`https://objkt.com/tokens/${addr}/${id}`} target="_blank" rel="noopener noreferrer" className="nft-thumbnail" style={{ textDecoration: 'none' }}>
          {imageUri ? (
            <img src={imageUri} alt={title} loading="lazy" />
          ) : (
            <ImageIcon size={32} color="var(--text-secondary)" opacity={0.3} />
          )}
        </a>

        <div className="nft-header" style={{ marginTop: '0.5rem' }}>
          <a href={`https://objkt.com/tokens/${addr}/${id}`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none', color: 'inherit' }}>
            <h3 className="nft-title">{title}</h3>
          </a>
          <span className="nft-id">#{id}</span>
        </div>
        
        <div className="nft-meta">
          <div className="meta-row">
            <Layers size={14} />
            <a href={`https://objkt.com/collections/${addr}`} target="_blank" rel="noopener noreferrer" className="meta-link">
              {collectionName}
            </a>
          </div>

          {creatorName && creatorMeta && (
            <div className="meta-row">
              <Paintbrush size={14} />
              <a href={`https://objkt.com/users/${creatorMeta.address}`} target="_blank" rel="noopener noreferrer" className="meta-link">
                {creatorLogo && <img src={creatorLogo} alt="creator" style={{ width: 14, height: 14, borderRadius: '50%' }} />}
                <span>{creatorName}</span>
              </a>
            </div>
          )}

          <div className="meta-row">
            <User size={14} />
            <a href={`https://objkt.com/users/${token.value?.owner}`} target="_blank" rel="noopener noreferrer" className="meta-link">
              {ownerLogo && <img src={ownerLogo} alt="owner" style={{ width: 14, height: 14, borderRadius: '50%' }} />}
              <span>{ownerName}</span>
            </a>
          </div>
          
          <div style={{ marginTop: '0.25rem' }}>
            <span className={`status-badge ${isSuited ? 'suited' : ''}`}>
              {isSuited ? 'Suited' : 'Unsuited'}
            </span>
          </div>
        </div>

        {address && isMine && isSuited && (
          <button 
            className="btn btn-primary"
            style={{ marginTop: 'auto' }}
            onClick={() => unsuitToken(id, addr)}
            disabled={actionLoading === id}
          >
            {actionLoading === id ? (
              <><Loader2 size={16} className="spinner" /> Processing...</>
            ) : (
              <><ShieldOff size={16} /> Unsuit Token</>
            )}
          </button>
        )}
      </div>
    );
  };

  const mySuitedTokensCount = tokens.filter(t => t.value?.owner === address && t.value?.suited).length;

  return (
    <>
      <Toaster 
        position="bottom-center" 
        toastOptions={{ 
          duration: 6000,
          style: { 
            background: 'var(--bg-card)', 
            color: 'var(--text-primary)', 
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius)',
            fontSize: '0.875rem',
            fontWeight: 500
          } 
        }} 
      />
      <div className="header">
        <div className="title-group">
          <Sword size={24} color="var(--accent)" />
          <h1>Chainborn Rescue</h1>
        </div>
        
        {address ? (
          <div className="wallet-dropdown-container">
            <button className="wallet-btn" onClick={() => setWalletMenuOpen(!walletMenuOpen)}>
              <img src={`https://services.tzkt.io/v1/avatars-dark/${address}`} alt="avatar" />
              {address.slice(0,6)}...{address.slice(-4)}
              <ChevronDown size={16} color="var(--text-secondary)" />
            </button>
            
            {walletMenuOpen && (
              <div className="wallet-dropdown-menu">
                <a href={`https://tzkt.io/${address}`} target="_blank" rel="noopener noreferrer" className="dropdown-item">
                  <Search size={14} />
                  Blockexplorer
                </a>
                <button className="dropdown-item" onClick={() => { disconnectWallet(); setWalletMenuOpen(false); }}>
                  <LogOut size={14} />
                  Disconnect
                </button>
              </div>
            )}
          </div>
        ) : (
          <button className="btn btn-primary" onClick={connectWallet}>
            <Wallet size={16} /> Connect Wallet
          </button>
        )}
      </div>

      <div className="controls-panel">
        <div className="controls-panel-row">
          <div className="search-wrapper" style={{ flex: '1 1 200px', margin: 0 }}>
            <Search size={16} className="search-icon" />
            <input 
              type="text" 
              className="search-input" 
              placeholder="Search by name, owner, contract..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <select 
              className="select-input" 
              style={{ width: 'auto' }}
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as any)}
            >
              <option value="NONE">No Grouping</option>
              <option value="CONTRACT">Group by Collection</option>
              <option value="OWNER">Group by Owner</option>
            </select>

            <label className="toggle-wrapper">
              <input 
                type="checkbox" 
                checked={showUnsuited} 
                onChange={(e) => setShowUnsuited(e.target.checked)} 
              />
              Show Unsuited
            </label>
          </div>
        </div>

        {address && (
          <>
            <div className="controls-panel-divider"></div>
            <div className="controls-panel-row">
              <div className="tabs">
                <button 
                  className={`tab ${viewMode === 'ALL' ? 'active' : ''}`}
                  onClick={() => setViewMode('ALL')}
                >
                  All Assets
                </button>
                <button 
                  className={`tab ${viewMode === 'MINE' ? 'active' : ''}`}
                  onClick={() => setViewMode('MINE')}
                >
                  My Assets
                </button>
              </div>
              
              {mySuitedTokensCount > 0 && (
                <button 
                  className="btn btn-primary"
                  onClick={unsuitAll}
                  disabled={actionLoading === 'ALL'}
                >
                  {actionLoading === 'ALL' ? (
                    <><Loader2 size={16} className="spinner" /> Processing...</>
                  ) : (
                    <><ShieldOff size={16} /> Unsuit All ({mySuitedTokensCount})</>
                  )}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <main>
        {fetching ? (
          <div className="loading-container">
            <Loader2 className="spinner" size={32} />
          </div>
        ) : (
          <>
            {filteredAndGroupedTokens.length > 0 ? (
              filteredAndGroupedTokens.map(group => (
                <div key={group.contract || group.groupName} className="group-section">
                  <div className="group-header" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', overflow: 'hidden' }}>
                      {group.contract ? (
                         <a href={`https://objkt.com/collections/${group.contract}`} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'none', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                           {group.groupName}
                         </a>
                      ) : (
                         <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{group.groupName}</span>
                      )}
                      <span className="group-header-count">{group.items.length}</span>
                    </div>
                    
                    {group.creator && (
                      <a 
                        href={`https://objkt.com/users/${group.creator.address}`} 
                        target="_blank" 
                        rel="noopener noreferrer" 
                        className="meta-link"
                        style={{ fontSize: '0.875rem', fontWeight: 'normal', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.5rem', whiteSpace: 'nowrap' }}
                      >
                        <Paintbrush size={14} />
                        {group.creator.logo && <img src={resolveIpfs(group.creator.logo)} alt="creator" style={{ width: 16, height: 16, borderRadius: '50%' }} />}
                        <span>{getHolderName(group.creator, group.creator.address)}</span>
                      </a>
                    )}
                  </div>
                  <div className="nft-grid">
                    {group.items.map((token, i) => renderTokenCard(token, i))}
                  </div>
                </div>
              ))
            ) : (
              <div className="empty-state">
                <Sword size={48} style={{ opacity: 0.2, marginBottom: '1rem' }} />
                <p>No tokens found matching your filters.</p>
              </div>
            )}
          </>
        )}
      </main>

      <footer className="footer">
        Powered by <a href="https://tzkt.io/" target="_blank" rel="noreferrer">TzKT API</a> &amp; <a href="https://objkt.com/" target="_blank" rel="noreferrer">Objkt API</a> <br/>
        Built by <a href="https://x.com/webidente" target="_blank" rel="noreferrer">@webidente</a>
      </footer>
    </>
  );
}
