/**
 * Store — Tâches.
 *
 * Slice extraite de src/store.js (constat R5 de l’audit du 29/09/2026), à
 * l’identique. Le store reste unique et persisté sous le même nom : voir
 * src/store.js, qui assemble les slices et porte la persistance.
 */
// Identifiant libre, même pour plusieurs tâches ajoutées dans la même
// milliseconde : Ella en ajoute plusieurs d'un coup (TasksMap.jsx), l'import
// des rappels aussi. Avec Date.now() seul, elles partageaient le même id, et
// modifier ou supprimer l'une touchait les autres.
const identifiantLibre = (tasks) => {
    const base = Date.now().toString();
    let id = base;
    for (let k = 1; tasks.some((t) => t.id === id); k++) id = `${base}-${k}`;
    return id;
};

export const createTasksSlice = (set) => ({
    tasks: [],

    // --- Task Management Actions ---
    addTask: (task) => set((state) => ({
        tasks: [...state.tasks, {
            description: '',
            attachments: [],
            annotations: '',
            ...task,
            id: identifiantLibre(state.tasks)
        }]
    })),

    updateTaskStatus: (taskId, newStatus) => set((state) => ({
        tasks: state.tasks.map(t => t.id === taskId ? { ...t, status: newStatus } : t)
    })),

    editTask: (taskId, updatedData) => set((state) => ({
        tasks: state.tasks.map(t => t.id === taskId ? { ...t, ...updatedData } : t)
    })),

    deleteTask: (taskId) => set((state) => ({
        tasks: state.tasks.filter(t => t.id !== taskId)
    })),
});
