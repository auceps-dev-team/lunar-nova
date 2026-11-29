/** @jsxImportSource react */
import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import useAppStore from '../store';
import { useTranslation } from 'react-i18next';
import { DEFAULT_MENU_ITEMS } from '../constants/menuItems';
import { filtrerMenu } from '../utils/fonctionnalites';

import {
    DndContext,
    closestCenter,
    PointerSensor,
    useSensor,
    useSensors,
    DragOverlay,
} from '@dnd-kit/core';
import {
    SortableContext,
    verticalListSortingStrategy,
    useSortable,
    arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

import '../styles/global.css';

// ─────────────────────────────────────────────────────────────
//  Constants
// ─────────────────────────────────────────────────────────────
const INSTANCE_ICONS = {
    phone: <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>,
    briefcase: <path d="M20 7h-4V5l-2-2h-4L8 5v2H4c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V9c0-1.1-.9-2-2-2zm-6 0h-4V5h4v2z"></path>,
    user: <g><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></g>,
    star: <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>,
    message: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
};

const INSTANCE_COLORS = [
    { name: 'green', value: '#22c55e', shadow: 'rgba(34,197,94,0.6)' },
    { name: 'blue', value: '#3b82f6', shadow: 'rgba(59,130,246,0.6)' },
    { name: 'purple', value: '#a855f7', shadow: 'rgba(168,85,247,0.6)' },
    { name: 'orange', value: '#f97316', shadow: 'rgba(249,115,22,0.6)' },
    { name: 'pink', value: '#ec4899', shadow: 'rgba(236,72,153,0.6)' }
];

// Default menu item definitions — IDs must be stable
// ─────────────────────────────────────────────────────────────
//  Drag Handle Icon
// ─────────────────────────────────────────────────────────────
const DragHandleIcon = () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="text-gray-500 hover:text-gray-300 cursor-grab active:cursor-grabbing shrink-0 transition-colors">
        <circle cx="9" cy="5" r="1.5" /><circle cx="15" cy="5" r="1.5" />
        <circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="12" r="1.5" />
        <circle cx="9" cy="19" r="1.5" /><circle cx="15" cy="19" r="1.5" />
    </svg>
);

// ─────────────────────────────────────────────────────────────
//  Sortable Nav Item
// ─────────────────────────────────────────────────────────────
const SortableNavItem = ({ item, currentPath, t, waAnalysis, resetWaAnalysis }) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
    const [expanded, setExpanded] = useState(() => {
        if (item.matchPrefix) return currentPath.startsWith(item.matchPrefix);
        return false;
    });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
    };

    const isActive = item.to
        ? (currentPath === item.to || (item.to !== '/' && currentPath === item.to))
        : (item.matchPrefix ? currentPath.startsWith(item.matchPrefix) : false);

    const linkClass = `flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors group ${isActive
        ? 'bg-primary/20 text-primary border border-primary/20'
        : 'text-gray-300 hover:bg-white/5 hover:text-white'}`;

    if (item.isDropdown) {
        return (
            <div ref={setNodeRef} style={style} className="select-none">
                <div className="flex items-center gap-1 group/menu">
                    <span {...attributes} {...listeners} className="flex items-center pl-1 py-2 opacity-0 group-hover/menu:opacity-100 transition-opacity">
                        <DragHandleIcon />
                    </span>
                    <button
                        onClick={() => setExpanded(!expanded)}
                        className={`flex-1 flex items-center justify-between px-3 py-2.5 rounded-lg transition-colors ${isActive ? 'bg-primary/20 text-primary border border-primary/20' : 'text-gray-300 hover:bg-white/5 hover:text-white'}`}
                    >
                        <div className="flex items-center gap-3">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                {item.icon}
                            </svg>
                            <span className="text-sm font-medium">{t(item.labelKey)}</span>
                            {/* WhatsApp analysis badge */}
                            {item.id === 'whatsapp' && waAnalysis?.isRunning && (
                                <span className="flex items-center gap-1 ml-1 bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                                    <svg className="animate-spin h-2.5 w-2.5 shrink-0" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                                    {waAnalysis.totalProcessed}/{waAnalysis.totalContacts}
                                    <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); resetWaAnalysis(); }} onKeyDown={(e) => e.key === 'Enter' && resetWaAnalysis()} className="ml-0.5 cursor-pointer hover:text-red-400 transition-colors" title="Arrêter l'analyse">✕</span>
                                </span>
                            )}
                        </div>
                        <svg className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                    </button>
                </div>

                <div className={`overflow-hidden transition-all duration-300 pl-11 pr-3 space-y-1 ${expanded ? 'max-h-96 py-1' : 'max-h-0 py-0'}`}>
                    {item.children.map(child => (
                        <Link
                            key={child.id}
                            to={child.to}
                            className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-colors text-sm ${currentPath === child.to ? 'bg-white/10 text-white font-medium' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                        >
                            <span className="truncate">{t(child.labelKey)}</span>
                        </Link>
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div ref={setNodeRef} style={style} className="flex items-center gap-1 group/menu select-none">
            <span {...attributes} {...listeners} className="flex items-center pl-1 py-2 opacity-0 group-hover/menu:opacity-100 transition-opacity">
                <DragHandleIcon />
            </span>
            <Link to={item.to} className={`flex-1 ${linkClass}`}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    {item.icon}
                </svg>
                <span className="text-sm font-medium">{t(item.labelKey)}</span>
            </Link>
        </div>
    );
};

// ─────────────────────────────────────────────────────────────
//  Sortable Instance Item
// ─────────────────────────────────────────────────────────────
const SortableInstanceItem = ({ instance, activeId, onSelect, onRemove, onEditClick, editingId, editForm, setEditForm, handleSaveEdit, setEditingId }) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: instance.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
    };

    const activeColorObj = INSTANCE_COLORS.find(c => c.name === (instance.color || 'green')) || INSTANCE_COLORS[0];
    const IconPath = INSTANCE_ICONS[instance.icon || 'phone'] || INSTANCE_ICONS.phone;
    const isEditing = editingId === instance.id;

    if (isEditing) {
        return (
            <div key={instance.id} className="bg-white/10 p-3 rounded-lg border border-white/20 flex flex-col gap-3">
                <input
                    type="text"
                    value={editForm.name}
                    onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                    className="bg-sidebar-dark border border-white/20 rounded px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary w-full"
                    placeholder="Nom de l'instance"
                />
                <div className="flex flex-col gap-2 border-t border-white/10 pt-2">
                    <div className="flex flex-wrap gap-2">
                        {INSTANCE_COLORS.map(c => (
                            <div
                                key={c.name}
                                onClick={() => setEditForm({ ...editForm, color: c.name })}
                                className={`size-4 rounded-full cursor-pointer transition-transform ${editForm.color === c.name ? 'scale-125 ring-2 ring-white shadow-soft' : 'opacity-50 hover:opacity-100'}`}
                                style={{ backgroundColor: c.value }}
                            />
                        ))}
                    </div>
                    <div className="flex flex-wrap gap-1 mt-1">
                        {Object.keys(INSTANCE_ICONS).map(iconName => (
                            <div
                                key={iconName}
                                onClick={() => setEditForm({ ...editForm, icon: iconName })}
                                className={`p-1 rounded cursor-pointer transition-colors ${editForm.icon === iconName ? 'bg-white/20 text-white shadow-soft' : 'text-gray-400 hover:text-white hover:bg-white/5'}`}
                            >
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    {INSTANCE_ICONS[iconName]}
                                </svg>
                            </div>
                        ))}
                    </div>
                </div>
                <div className="flex gap-2">
                    <button onClick={(e) => { e.stopPropagation(); setEditingId(null); }} className="flex-1 py-1 text-xs text-gray-300 hover:bg-white/10 rounded">Annuler</button>
                    <button onClick={(e) => handleSaveEdit(e, instance.id)} className="flex-1 py-1 text-xs bg-primary text-white rounded hover:bg-primary/90">Sauvegarder</button>
                </div>
            </div>
        );
    }

    return (
        <div
            ref={setNodeRef}
            style={style}
            className={`group flex items-center justify-between px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${activeId === instance.id
                ? 'bg-white/5 border-white/5 text-white'
                : 'border-transparent text-gray-400 hover:bg-white/5 hover:text-white'
            }`}
            onClick={() => onSelect(instance.id)}
        >
            {/* Drag Handle */}
            <span {...attributes} {...listeners} onClick={e => e.stopPropagation()} className="mr-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <DragHandleIcon />
            </span>

            <Link to="/whatsapp-hub" className="flex items-center gap-3 flex-1 min-w-0">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                    {IconPath}
                </svg>
                <span className="text-sm font-medium truncate">{instance.name}</span>
            </Link>

            <div className="flex items-center gap-2">
                {activeId === instance.id && (
                    <span className="size-2 rounded-full" style={{ backgroundColor: activeColorObj.value, boxShadow: `0 0 8px ${activeColorObj.shadow}` }}></span>
                )}
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                        className="text-gray-500 hover:text-white transition-colors p-[2px]"
                        onClick={(e) => onEditClick(e, instance)}
                    >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                    </button>
                    <button
                        className="text-gray-500 hover:text-red-400 transition-colors p-[2px]"
                        onClick={(e) => { e.stopPropagation(); onRemove(instance.id); }}
                    >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>
                    </button>
                </div>
            </div>
        </div>
    );
};

// ─────────────────────────────────────────────────────────────
//  Sidebar (Main Component)
// ─────────────────────────────────────────────────────────────
const Sidebar = ({ instances, activeId, onSelect, onAdd, onRemove, onUpdate, currentPath }) => {
    const [editingId, setEditingId] = useState(null);
    const [editForm, setEditForm] = useState({ name: '', color: '', icon: '' });
    const { t } = useTranslation();
    const userProfile = useAppStore(state => state.userProfile) || {};
    const hasProfileName = Boolean(userProfile.firstName || userProfile.companyName);
    const waAnalysis = useAppStore(state => state.waAnalysis);
    const resetWaAnalysis = useAppStore(state => state.resetWaAnalysis);
    const updateSettings = useAppStore(state => state.updateSettings);
    // Sélection sans repli : `|| []` produirait un tableau neuf à chaque rendu,
    // ce qui invaliderait les useMemo ci-dessous en permanence. Le cas indéfini
    // est traité dans les mémos, dont la dépendance reste ainsi stable.
    const savedMenuOrder = useAppStore(state => state.appSettings?.mainMenuOrder);
    const hiddenMenuItems = useAppStore(state => state.appSettings?.hiddenMenuItems);
    const etatFonctionnalites = useAppStore(state => state.fonctionnalites);

    const [sidebarWidth, setSidebarWidth] = useState(260);
    const [isResizing, setIsResizing] = useState(false);
    const [activeNavItem, setActiveNavItem] = useState(null);
    const [, setActiveInstanceItem] = useState(null);

    // Build ordered menu from saved order or default
    const orderedMenu = useMemo(() => {
        if (!savedMenuOrder || savedMenuOrder.length === 0) return DEFAULT_MENU_ITEMS;
        const itemMap = Object.fromEntries(DEFAULT_MENU_ITEMS.map(i => [i.id, i]));
        const ordered = savedMenuOrder.map(id => itemMap[id]).filter(Boolean);
        // Append any new items that aren't already in saved order
        const remaining = DEFAULT_MENU_ITEMS.filter(i => !savedMenuOrder.includes(i.id));
        return [...ordered, ...remaining];
    }, [savedMenuOrder]);

    // Liste dérivée, et non copiée dans un état local. `useState(orderedMenu)`
    // figeait la valeur du premier rendu : ni les réglages restaurés depuis
    // IndexedDB — qui arrivent de façon asynchrone — ni le masquage d'un onglet
    // ne se reflétaient avant un redémarrage.
    //
    // Les entrées des fonctionnalités éteintes (Marketplace) sont retirées,
    // quel que soit hiddenMenuItems : masquer n'est qu'un réglage
    // d'affichage, éteindre vient du backend.
    const menuItems = useMemo(() => {
        const hidden = hiddenMenuItems || [];
        const visibles = hidden.length === 0
            ? orderedMenu
            : orderedMenu.filter(item => !hidden.includes(item.id));
        return filtrerMenu(visibles, etatFonctionnalites);
    }, [orderedMenu, hiddenMenuItems, etatFonctionnalites]);

    // DnD sensors
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
    );

    // ─── Sidebar Resize ───
    const startResizing = (mouseDownEvent) => {
        mouseDownEvent.preventDefault();
        setIsResizing(true);
        const startWidth = sidebarWidth;
        const startX = mouseDownEvent.clientX;
        const onMouseMove = (e) => {
            const newWidth = Math.max(180, Math.min(450, startWidth + (e.clientX - startX)));
            setSidebarWidth(newWidth);
        };
        const onMouseUp = () => {
            setIsResizing(false);
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
        };
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    };

    // ─── Instance Edit ───
    const handleEditClick = (e, instance) => {
        e.stopPropagation();
        setEditingId(instance.id);
        setEditForm({ name: instance.name || '', color: instance.color || 'green', icon: instance.icon || 'phone' });
    };
    const handleSaveEdit = (e, id) => {
        e.stopPropagation();
        onUpdate(id, editForm);
        setEditingId(null);
    };

    // ─── Nav Menu DnD ───
    const handleNavDragStart = (event) => {
        setActiveNavItem(menuItems.find(i => i.id === event.active.id) || null);
    };
    const handleNavDragEnd = (event) => {
        const { active, over } = event;
        setActiveNavItem(null);
        if (!over || active.id === over.id) return;

        // Le réordonnancement s'applique à la liste COMPLÈTE, pas à la liste
        // affichée : sans cela, déplacer un onglet visible ferait perdre leur
        // position aux onglets masqués, qui réapparaîtraient en fin de liste.
        const ids = orderedMenu.map(i => i.id);
        const oldIndex = ids.indexOf(active.id);
        const newIndex = ids.indexOf(over.id);
        if (oldIndex === -1 || newIndex === -1) return;

        updateSettings({ mainMenuOrder: arrayMove(ids, oldIndex, newIndex) });
    };

    // ─── Instances DnD ───
    const instanceIds = useMemo(() => instances.map(i => i.id), [instances]);
    const handleInstancesDragEnd = (event) => {
        const { active, over } = event;
        setActiveInstanceItem(null);
        if (active.id !== over?.id) {
            const oldIndex = instances.findIndex(i => i.id === active.id);
            const newIndex = instances.findIndex(i => i.id === over.id);
            const reordered = arrayMove(instances, oldIndex, newIndex);
            // Propagate up to App (which calls setInstances in store)
            onUpdate('__reorder__', reordered);
        }
    };

    return (
        <div className="flex relative h-full shrink-0 group/sidebar" style={{ width: `${sidebarWidth}px`, transition: 'width 0.1s' }}>
            <aside className="w-full flex-col bg-sidebar-dark rounded-lg shadow-soft overflow-hidden shrink-0 text-white flex h-full">
                {/* Logo */}
                <div className="p-5 flex items-center gap-3 border-b border-white/10">
                    <div className="size-10 flex items-center justify-center shrink-0">
                        <img src="./assets/WaCopilot Logo.svg" alt="WaCopilote" className="w-full h-full object-contain" />
                    </div>
                    <h1 className="font-display font-bold text-xl tracking-tight text-white">WaCopilote</h1>
                </div>

                <nav className="flex-1 overflow-y-auto scrollbar-hide py-4 px-3 space-y-1">
                    <div className="text-xs font-semibold text-gray-400 px-3 mb-2 uppercase tracking-wider">{t('main')}</div>

                    {/* ── Draggable Main Menu ── */}
                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragStart={handleNavDragStart}
                        onDragEnd={handleNavDragEnd}
                    >
                        <SortableContext items={menuItems.map(i => i.id)} strategy={verticalListSortingStrategy}>
                            {menuItems.map(item => (
                                <SortableNavItem
                                    key={item.id}
                                    item={item}
                                    currentPath={currentPath}
                                    t={t}
                                    waAnalysis={waAnalysis}
                                    resetWaAnalysis={resetWaAnalysis}
                                />
                            ))}
                        </SortableContext>
                        <DragOverlay>
                            {activeNavItem && (
                                <div className="flex items-center gap-3 px-3 py-2.5 rounded-lg bg-sidebar-dark/90 border border-white/10 text-gray-200 shadow-2xl ring-1 ring-emerald-500/30 backdrop-blur-sm opacity-90">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">{activeNavItem.icon}</svg>
                                    <span className="text-sm font-medium">{t(activeNavItem.labelKey)}</span>
                                </div>
                            )}
                        </DragOverlay>
                    </DndContext>

                    {/* ── Instances Section ── */}
                    <div className="text-xs font-semibold text-gray-400 px-3 mt-6 mb-2 uppercase tracking-wider flex items-center justify-between">
                        <span>{t('instances')}</span>
                        <button className="text-gray-400 hover:text-white transition-colors" onClick={onAdd} title={t('newInstance')}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                        </button>
                    </div>

                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleInstancesDragEnd}
                    >
                        <SortableContext items={instanceIds} strategy={verticalListSortingStrategy}>
                            {instances.map(instance => (
                                <SortableInstanceItem
                                    key={instance.id}
                                    instance={instance}
                                    activeId={activeId}
                                    onSelect={onSelect}
                                    onRemove={onRemove}
                                    onEditClick={handleEditClick}
                                    editingId={editingId}
                                    editForm={editForm}
                                    setEditForm={setEditForm}
                                    handleSaveEdit={handleSaveEdit}
                                    setEditingId={setEditingId}
                                />
                            ))}
                        </SortableContext>
                    </DndContext>
                </nav>

                {/* User Profile */}
                <div className="p-4 border-t border-white/10 mt-auto">
                    <Link to="/profile" className="flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-white/5 transition-colors cursor-pointer text-white">
                        {/* Plus de connexion depuis le retrait de Google : le profil
                            s'affiche dès qu'il porte un nom ou une entreprise. */}
                        <div className="size-10 border-2 border-white/10 rounded-full bg-primary/20 flex flex-col items-center justify-center font-bold text-sm text-primary overflow-hidden shrink-0">
                            {userProfile.profilePicture ? (
                                <img src={userProfile.profilePicture} alt="Profile" className="w-full h-full object-cover" />
                            ) : hasProfileName ? (
                                (userProfile.firstName || userProfile.companyName).charAt(0).toUpperCase()
                            ) : (
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                            )}
                        </div>
                        <div className="flex-1 min-w-0">
                            {hasProfileName ? (
                                <>
                                    <p className="text-sm font-medium text-white truncate">{userProfile.firstName ? `${userProfile.firstName} ${userProfile.lastName || ''}`.trim() : userProfile.companyName}</p>
                                    <p className="text-xs text-gray-400 truncate">{userProfile.email || userProfile.companyName || ''}</p>
                                </>
                            ) : (
                                <>
                                    <p className="text-sm font-medium text-white truncate">{t('profileToComplete')}</p>
                                    <p className="text-xs text-gray-400 truncate">{t('profileToCompleteHint')}</p>
                                </>
                            )}
                        </div>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                    </Link>
                </div>
            </aside>

            {/* Resize Handle */}
            <div
                className={`w-2 cursor-col-resize shrink-0 transition-colors flex items-center justify-center z-20 group -ml-1 absolute right-[-4px] top-0 bottom-0 ${isResizing ? 'bg-white/20' : 'hover:bg-white/10'}`}
                onMouseDown={startResizing}
                title={t('dragToResizeSidebar')}
            >
                <div className={`w-1 h-8 rounded-full transition-colors ${isResizing ? 'bg-white' : 'bg-gray-500 group-hover:bg-white'}`} />
            </div>

            {isResizing && <div className="fixed inset-0 z-50 cursor-col-resize select-none" />}
        </div>
    );
};

export default Sidebar;

