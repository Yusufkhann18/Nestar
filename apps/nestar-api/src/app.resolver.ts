import {Mutation, Query, Resolver} from '@nestjs/graphql';

@Resolver() // it makes the class resolver . Boyutuvchi
export class AppResolver {
    @Query(() => String) // get
    public sayHello(): string {
        return 'GraphQL API Server'
    }
    // @Mutation // post
}