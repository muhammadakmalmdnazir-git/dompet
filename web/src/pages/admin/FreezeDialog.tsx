import { useEffect, useId, useRef, useState } from 'react'
import { Alert, Button } from '../../components/ui'
import { useSetUserStatus, type AdminUser } from '../../lib/admin'

// Asks for a reason, then freezes/unfreezes. Uses the browser's built-in <dialog>:
// showModal() gives focus trapping, Esc to close and a backdrop for free.
export function FreezeDialog({ user, onClose }: { user: AdminUser | null; onClose: () => void }) {
    const dialogRef = useRef<HTMLDialogElement>(null)
    const reasonId = useId()
    const [reason, setReason] = useState('')
    const setStatus = useSetUserStatus()
    const action = user?.status === 'FROZEN' ? 'unfreeze' : 'freeze'

    // Open the dialog whenever a user is chosen; close it when cleared.
    useEffect(() => {
        const dialog = dialogRef.current
        if (!dialog) return
        if (user && !dialog.open) dialog.showModal()
        if (!user && dialog.open) dialog.close()
    }, [user])

    function close() {
        setReason('')
        setStatus.reset()
        onClose()
    }

    function submit(e: React.FormEvent) {
        e.preventDefault()
        if (!user) return
        setStatus.mutate({ userId: user.id, action, reason: reason.trim() }, { onSuccess: close })
    }

    const tooShort = reason.trim().length < 3

    return (
        <dialog
            ref={dialogRef}
            onClose={close} // Esc key
            aria-labelledby={`${reasonId}-title`}
            className="m-auto w-full max-w-md rounded-2xl p-0 shadow-xl backdrop:bg-slate-900/40"
        >
            {user && (
                <form onSubmit={submit} className="space-y-4 p-6">
                    <h2 id={`${reasonId}-title`} className="text-lg font-semibold">
                        {action === 'freeze' ? `Freeze ${user.name}?` : `Unfreeze ${user.name}?`}
                    </h2>
                    <p className="text-sm text-slate-600">
                        {action === 'freeze'
                            ? 'They will be logged out of everything immediately and cannot log in or move money until unfrozen.'
                            : 'They will be able to log in and move money again.'}
                    </p>
                    {setStatus.isError && <Alert>{setStatus.error.message}</Alert>}
                    <div className="space-y-1.5">
                        <label htmlFor={reasonId} className="block text-sm font-medium text-slate-700">
                            Reason (saved in the audit log)
                        </label>
                        <textarea
                            id={reasonId}
                            rows={3}
                            maxLength={200}
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            className="block w-full rounded-lg border-0 px-3 py-2 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-brand-600 focus:outline-none"
                        />
                    </div>
                    <div className="flex justify-end gap-2">
                        <Button type="button" variant="secondary" onClick={close}>
                            Cancel
                        </Button>
                        <Button type="submit" variant={action === 'freeze' ? 'danger' : 'primary'} disabled={tooShort} loading={setStatus.isPending}>
                            {action === 'freeze' ? 'Freeze account' : 'Unfreeze account'}
                        </Button>
                    </div>
                </form>
            )}
        </dialog>
    )
}