import { redirect } from 'next/navigation'

// With Google sign-in there is no separate sign-up: the first sign-in creates the account.
export default function SignupPage() {
    redirect('/login?signup=1')
}
