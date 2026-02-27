import { NextAuthOptions, getServerSession } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
import prisma from './prisma';

const isDev = process.env.NODE_ENV !== 'production';
const hasGoogle =
  !!process.env.GOOGLE_CLIENT_ID &&
  process.env.GOOGLE_CLIENT_ID !== 'your-google-client-id';

export const authOptions: NextAuthOptions = {
  providers: [
    // ── Dev-only: sign in with any email, no password ──────────────────────
    ...(isDev
      ? [
          CredentialsProvider({
            id: 'dev-email',
            name: 'Dev Email',
            credentials: {
              email: { label: 'Email', type: 'email', placeholder: 'you@example.com' },
              fullName: { label: 'Full Name', type: 'text', placeholder: 'Your Name' },
            },
            async authorize(credentials) {
              if (!credentials?.email) return null;

              const person = await prisma.person.upsert({
                where: { email: credentials.email },
                create: {
                  fullName: credentials.fullName || credentials.email.split('@')[0],
                  email: credentials.email,
                },
                update: {},
              });

              return {
                id: person.id,
                personId: person.id,
                email: person.email,
                name: person.fullName,
              };
            },
          }),
        ]
      : []),

    // ── Google OAuth (production / when credentials are set) ───────────────
    ...(hasGoogle
      ? [
          GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          }),
        ]
      : []),
  ],

  callbacks: {
    async signIn({ user, account }) {
      if (!user.email) return false;

      // Google OAuth path — upsert with gmail flag
      if (account?.provider === 'google') {
        const person = await prisma.person.upsert({
          where: { email: user.email },
          create: {
            fullName: user.name ?? user.email,
            email: user.email,
            avatarUrl: user.image,
            gmailConnected: true,
          },
          update: {
            fullName: user.name ?? undefined,
            avatarUrl: user.image ?? undefined,
            gmailConnected: true,
          },
        });
        user.personId = person.id;
      }

      // Credentials path — personId already set by authorize()
      return true;
    },

    async jwt({ token, user }) {
      if (user?.personId) {
        token.personId = user.personId;
      }
      return token;
    },

    async session({ session, token }) {
      session.user.personId = token.personId as string;
      return session;
    },
  },

  session: { strategy: 'jwt' },
};

export function getSession() {
  return getServerSession(authOptions);
}
