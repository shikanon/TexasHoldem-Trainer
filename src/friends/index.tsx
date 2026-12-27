import { Lobby } from './Lobby'
import { Room } from './Room'
import { useFriends } from './useFriends'
import './friends.css'
export default function Friends({ name }: { name: string }) {
  const session = useFriends(name)
  return (
    <div className="friends">
      {session.room ? (
        <Room key={session.room.code} r={session.room} s={session} />
      ) : (
        <Lobby key={session.revision} s={session} />
      )}
    </div>
  )
}
